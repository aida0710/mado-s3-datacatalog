import { api } from '../lib/api/client'
import { useSniffedText } from '../lib/useSniffedText'
import { TextPreviewBody } from './TextPreviewBody'
import { UnsupportedPreview } from './UnsupportedPreview'
import { useLocale } from '../i18n/useLocale'
import { translate } from '../i18n/translate'

export function PreviewText({ connectionId, bucket, k }: { connectionId: string; bucket: string; k: string }) {
  useLocale()
  const sniffed = useSniffedText(api.textPreviewUrl(connectionId, bucket, k))

  if (sniffed.status === 'error') return <p className="notice error">{sniffed.message}</p>
  if (sniffed.status === 'loading') return <p className="muted">{translate('common.loading')}</p>
  if (sniffed.status === 'binary') return <UnsupportedPreview />
  return (
    <div className="preview-stack">
      <TextPreviewBody name={k} text={sniffed.text} truncated={sniffed.truncated} />
    </div>
  )
}
