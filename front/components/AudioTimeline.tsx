import { frequencyTicks, timeTicks } from '../lib/audioAxisTicks'
import { formatPlaybackTime } from '../lib/playbackTime'
import { SeekSurface } from './SeekSurface'
import { Waveform } from './Waveform'
import { useLocale } from '../i18n/useLocale'
import { translate } from '../i18n/translate'

interface Props {
  /** 波形のピーク。無ければ波形を描かない。 */
  peaks: Array<[number, number]> | null
  /** スペクトログラムの画像の URL。無ければ出さない。 */
  spectrogramUrl: string | null
  durationSec: number | null
  /** スペクトログラムの上端 (ナイキスト周波数) を決める。分からなければ周波数の目盛りを出さない。 */
  sampleRate: number | null
  progress: number
  /** 無ければ見るだけ (再生できない接続など)。 */
  onSeek?: (ratio: number) => void
}

// 目盛りの文字を端からはみ出させないよう、位置の比 (0〜1) だけ自分の大きさ分ずらす。
// 0 なら線の右 (上) に、1 なら線の左 (下) に、途中は線を中心に置く。
const tickOffset = (ratio: number): string => `${ratio * 100}%`

/**
 * 音声の時間軸。波形とスペクトログラムを 1 つの枠に重ね、枠全体で押して・引いてシークできる。
 * 下に時間の目盛り、スペクトログラムの左に周波数 (kHz) の目盛りを出す。スペクトログラムは
 * 縦軸が 0 Hz からナイキスト周波数までの線形 (ffmpeg showspectrumpic の既定) なので、それに合わせる。
 */
export function AudioTimeline({ peaks, spectrogramUrl, durationSec, sampleRate, progress, onSeek }: Props) {
  useLocale()
  const nyquistHz = sampleRate != null && sampleRate > 0 ? sampleRate / 2 : null
  const frequencies = nyquistHz != null ? frequencyTicks(nyquistHz) : []
  const times = durationSec != null ? timeTicks(durationSec) : []
  return (
    <div className="preview-audio-timeline">
      <SeekSurface
        className="preview-audio-plot"
        progress={progress}
        durationSec={durationSec}
        onSeek={onSeek}
        label={translate('waveform.playbackPosition')}
      >
        {peaks && <Waveform peaks={peaks} progress={progress} />}
        {spectrogramUrl && (
          <div className="preview-spectrogram-frame">
            {/* 画像の上で引いてシークするので、ブラウザの画像のドラッグを止める (始まると pointercancel で追えなくなる)。 */}
            <img
              className="preview-spectrogram"
              src={spectrogramUrl}
              alt={translate('previewAudio.spectrogram')}
              draggable={false}
            />
            {nyquistHz != null && (
              <div className="preview-frequency-axis" aria-hidden="true">
                {frequencies.map(hz => {
                  const ratio = hz / nyquistHz
                  return (
                    <span
                      key={hz}
                      className="preview-frequency-tick"
                      style={{ bottom: `${ratio * 100}%`, transform: `translateY(${tickOffset(ratio)})` }}
                    >
                      {hz / 1000} kHz
                    </span>
                  )
                })}
              </div>
            )}
          </div>
        )}
      </SeekSurface>
      {durationSec != null && times.length > 0 && (
        <div className="preview-time-axis" aria-hidden="true">
          {times.map(sec => {
            const ratio = sec / durationSec
            return (
              <span
                key={sec}
                className="preview-time-tick"
                style={{ left: `${ratio * 100}%`, transform: `translateX(-${tickOffset(ratio)})` }}
              >
                {formatPlaybackTime(sec)}
              </span>
            )
          })}
        </div>
      )}
    </div>
  )
}
