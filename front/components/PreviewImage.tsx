import { api } from '../lib/api/client'
import { ImageView } from './ImageView'

interface Props {
  connectionId: string
  bucket: string
  k: string
  /** 対象が無い (404) と分かったときに呼ぶ。ドロワーはピン留めとダウンロードを引っ込める (テキスト・音声と同じ)。 */
  onMissing?: () => void
}

export function PreviewImage({ connectionId, bucket, k, onMissing }: Props) {
  return (
    <div className="preview-stack">
      <ImageView src={api.imageUrl(connectionId, bucket, k)} name={k} onMissing={onMissing} />
    </div>
  )
}
