import { useEffect, useState } from 'react'
import { isNotFoundError } from '@mado/design-system/http'
import { api } from '../lib/api/client'
import { fetchApiResponse } from '../lib/api/http'
import { useMediaSrc } from '../lib/useMediaSrc'
import { localizeMessage } from '../i18n/localizeMessage'
import { useLocale } from '../i18n/useLocale'
import { translate } from '../i18n/translate'

interface Props {
  connectionId: string
  bucket: string
  k: string
  // tar内エントリのとき: k = tarのキー、entryPath = tar内パス
  entryPath?: string
  /** 対象が無い (404) と分かったときに呼ぶ。ドロワーはピン留めとダウンロードを引っ込める (テキスト・音声と同じ)。 */
  onMissing?: () => void
}

interface FetchFailure {
  message: string
  notFound: boolean
}

export function PreviewVideo({ connectionId, bucket, k, entryPath, onMissing }: Props) {
  useLocale()
  const directUrl = entryPath ? null : api.videoUrl(connectionId, bucket, k)
  const archiveEntryUrl = entryPath ? api.tarEntryUrl({ connectionId, bucket, key: k, entry: entryPath }) : null
  const { src, loading, error } = useMediaSrc({ directUrl, archiveEntryUrl, archiveKey: k })
  const label = entryPath ?? k
  const [videoFailed, setVideoFailed] = useState(false)
  const [directUrlFailure, setDirectUrlFailure] = useState<FetchFailure | null>(null)

  // 単体のファイルは <video> が URL を直接読むので、失敗しても理由 (無い・権限が無い) が画面から読めない。
  // 再生に失敗したときだけ、先頭の 1 バイトを取り直して API の答えを見る。形式が再生できないだけなら取れるので、
  // そのときは <video> の表示のままにする。
  useEffect(() => {
    if (!videoFailed || !directUrl) return
    const ctl = new AbortController()
    fetchApiResponse(directUrl, { headers: { Range: 'bytes=0-0' }, signal: ctl.signal })
      .then(response => response.body?.cancel())
      .catch((e: unknown) => {
        if (!ctl.signal.aborted) setDirectUrlFailure({ message: (e as Error).message, notFound: isNotFoundError(e) })
      })
    return () => ctl.abort()
  }, [videoFailed, directUrl])
  const missing = directUrlFailure?.notFound === true
  useEffect(() => {
    if (missing) onMissing?.()
  }, [missing, onMissing])

  const failureMessage = directUrlFailure?.message ?? error
  return (
    <div className="preview-stack">
      {loading && <p className="muted">{translate('previewVideo.fetchingVideo')}</p>}
      {failureMessage && (
        <p className="notice error">{translate('previewVideo.couldNotFetchVideo')}{' '}{localizeMessage(failureMessage)}</p>
      )}
      {src && !directUrlFailure && (
        <video
          aria-label={translate('previewVideo.videoPreviewOf', { value0: label })}
          className="preview-video"
          src={src}
          controls
          playsInline
          preload="metadata"
          onError={() => setVideoFailed(true)}
        />
      )}
    </div>
  )
}
