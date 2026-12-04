import { api } from '../lib/api/client'
import { ImageView } from './ImageView'

export function PreviewImage({ connectionId, bucket, k }: { connectionId: string; bucket: string; k: string }) {
  return (
    <div className="preview-stack">
      <ImageView src={api.imageUrl(connectionId, bucket, k)} name={k} />
    </div>
  )
}
