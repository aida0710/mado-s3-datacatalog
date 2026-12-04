import { useEffect, useRef, useState, type RefObject } from 'react'
import type { z } from 'zod'
import { api } from '../lib/api/client'
import type { MediaAnalyze } from '../lib/api/types'
import { formatAudioInfoLines } from '../lib/audioInfo'
import { previewAccess } from '../lib/previewAccess'
import { useAudioSrc } from '../lib/useAudioSrc'
import { useElapsedSeconds } from '../lib/useElapsedSeconds'
import { Waveform } from './Waveform'
import { useCapabilities } from '../lib/useCapabilities'
import { localizeMessage } from '../i18n/localizeMessage'
import { useLocale } from '../i18n/useLocale'
import { translate } from '../i18n/translate'

type Analyze = z.infer<typeof MediaAnalyze>

interface Props {
  connectionId: string
  bucket: string
  k: string
  // tar 内エントリのとき: k = tar のキー、entryPath = tar 内パス
  entryPath?: string
}

/**
 * 再生の操作。音声の取得 (useAudioSrc) はここに閉じ込め、再生が許されない接続ではマウントしない
 * (取得しても 403 になるだけなので)。再生の部分取得と波形解析の全量取得は別の経路で行う。
 */
function AudioPlayback({ connectionId, bucket, k, entryPath, audioRef }: Props & {
  audioRef: RefObject<HTMLAudioElement | null>
}) {
  useLocale()
  const { src, loading, error } = useAudioSrc({ connectionId, bucket, key: k, entryPath })
  if (loading) return <p className="muted">{translate('previewAudio.fetchingAudio')}</p>
  if (error) return <p className="notice error">{translate('previewAudio.couldNotFetchAudio')}{' '}{localizeMessage(error)}</p>
  if (!src) return null
  return <audio ref={audioRef} src={src} controls preload="metadata" />
}

/**
 * 音声のプレビュー。再生の操作、波形とスペクトログラムを 1 つの枠に重ねた時間軸、
 * 形式などの情報の行を縦に並べる。再生と解析は別の権限なので、再生できない接続でも
 * 解析が許されていれば波形と情報を出し、再生の場所に理由を書く。
 */
export function PreviewAudio({ connectionId, bucket, k, entryPath }: Props) {
  useLocale()
  const audioRef = useRef<HTMLAudioElement>(null)
  const [analyze, setAnalyze] = useState<Analyze | null>(null)
  const [analyzing, setAnalyzing] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [progress, setProgress] = useState(0)
  const caps = useCapabilities(connectionId)
  const access = previewAccess({ key: k, entryPath }, caps)

  // 解析はサーバー側キャッシュがあるので毎マウントで呼んでよい。ファイル切替時の
  // state リセットは呼び出し側 (key で再マウント) に任せ、ここでは同期 setState
  // で揃えない — effect 内の同期 setState は react-hooks/set-state-in-effect が
  // 検出するカスケード再レンダーの原因になるため。
  // 長尺はレスポンスまで時間がかかる — アンマウントで abort して ffmpeg を止める。
  //
  // 音声情報が無効な接続では解析そのものを呼ばない。解析はファイル全体を読むので、
  // ここで止めないと「オフにしたのに毎回フル DL される」ことになる。
  useEffect(() => {
    if (!access.audioInfo) return
    const ctl = new AbortController()
    api.mediaAnalyze({ connectionId, bucket, key: k, entryPath, signal: ctl.signal })
      .then(r => setAnalyze(r))
      .catch((e: unknown) => {
        if (!ctl.signal.aborted) setError((e as Error).message)
      })
      // 中断した古い呼び出しで「解析中」を消さない。権限の読み込みなどで effect が
      // 走り直すと、新しい呼び出しがまだ動いているのに経過の表示が消えてしまう。
      .finally(() => { if (!ctl.signal.aborted) setAnalyzing(false) })
    return () => ctl.abort()
  }, [connectionId, bucket, k, entryPath, access.audioInfo])
  const analyzingSeconds = useElapsedSeconds(analyzing && access.audioInfo)

  // 再生ヘッド追従 (rAF)。timeupdate はイベント間隔が粗く波形上でカクつく。
  useEffect(() => {
    let raf = 0
    const tick = (): void => {
      const a = audioRef.current
      if (a && a.duration > 0) setProgress(a.currentTime / a.duration)
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [])

  const onSeek = (ratio: number): void => {
    const a = audioRef.current
    if (a && Number.isFinite(a.duration)) a.currentTime = ratio * a.duration
  }

  const showWaveform = analyze != null && analyze.peaks.length > 0
  const showSpectrogram = analyze?.hasSpectrogram === true && caps.audioSpectrogram
  const lines = analyze ? infoLines(analyze) : []

  return (
    <div className="preview-stack preview-audio">
      {access.content
        ? <AudioPlayback connectionId={connectionId} bucket={bucket} k={k} entryPath={entryPath} audioRef={audioRef} />
        : <p className="muted">{translate('previewAudio.playbackDisabled')}</p>}
      {/* analyzing は初期値 true のまま据え置く (effect 内の同期 setState は
          react-hooks/set-state-in-effect に引っかかる) ので、権限側で出し分ける。 */}
      {analyzing && access.audioInfo && (
        <p className="muted">{translate('previewAudio.analyzing', { value0: analyzingSeconds })}</p>
      )}
      {error && <p className="preview-error">{translate('previewAudio.couldNotDisplayWaveform')}{' '}{localizeMessage(error)}</p>}
      {(showWaveform || showSpectrogram) && (
        <div className="preview-audio-timeline">
          {showWaveform && (
            <Waveform peaks={analyze.peaks} progress={progress} onSeek={access.content ? onSeek : undefined} />
          )}
          {showSpectrogram && (
            <img
              className="preview-spectrogram"
              src={api.spectrogramUrl(connectionId, analyze.cacheKey)}
              alt={translate('previewAudio.spectrogram')}
            />
          )}
        </div>
      )}
      {lines.length > 0 && (
        <div className="preview-audio-info">
          {lines.map(line => <p key={line} className="muted mono">{line}</p>)}
        </div>
      )}
    </div>
  )
}

function infoLines(analyze: Analyze): string[] {
  return formatAudioInfoLines(analyze.meta, analyze.durationSec, analyze.sampleRate)
}
