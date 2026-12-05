import { useEffect } from 'react'
import { api } from '../lib/api/client'
import { useSniffedText } from '../lib/useSniffedText'
import { TextPreviewBody } from './TextPreviewBody'
import { UnsupportedPreview } from './UnsupportedPreview'
import { useLocale } from '../i18n/useLocale'
import { translate } from '../i18n/translate'

interface Props {
  connectionId: string
  bucket: string
  k: string
  /** 対象が無い (404) と分かったときに呼ぶ。ドロワーはピン留めとダウンロードを引っ込める (音声と同じ)。 */
  onMissing?: () => void
}

export function PreviewText({ connectionId, bucket, k, onMissing }: Props) {
  useLocale()
  const sniffed = useSniffedText(api.textPreviewUrl(connectionId, bucket, k))
  const missing = sniffed.status === 'error' && sniffed.notFound
  useEffect(() => {
    if (missing) onMissing?.()
  }, [missing, onMissing])

  if (sniffed.status === 'error') return <p className="notice error">{sniffed.message}</p>
  if (sniffed.status === 'loading') return <p className="muted">{translate('common.loading')}</p>
  if (sniffed.status === 'binary') return <UnsupportedPreview />
  return (
    <div className="preview-stack">
      <TextPreviewBody name={k} text={sniffed.text} truncated={sniffed.truncated} totalBytes={sniffed.totalBytes} />
    </div>
  )
}
