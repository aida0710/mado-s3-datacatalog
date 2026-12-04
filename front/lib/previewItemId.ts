import { z } from 'zod'

/**
 * ドックに積むもの (ピン・デッキのトラック) が指すファイル。tar の中のエントリなら entryPath を持つ。
 * 再読み込みのあとに sessionStorage から戻すときも、この形で確かめる。
 */
export const PreviewItemTargetSchema = z.object({
  connectionId: z.string(),
  bucket: z.string(),
  key: z.string(),
  entryPath: z.string().optional(),
})
export type PreviewItemTarget = z.infer<typeof PreviewItemTargetSchema>

/**
 * ピンとデッキのトラックの ID。同じファイルを二重に積まないための比較と、積んであるかの判定に使う。
 * '|' は S3 のキーに現れないので、区切りが衝突しない。
 */
export function previewItemId({ connectionId, bucket, key, entryPath }: PreviewItemTarget): string {
  return [connectionId, bucket, key, entryPath ?? ''].join('|')
}
