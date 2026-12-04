/** ドックに積むもの (ピン・デッキのトラック) が指すファイル。tar の中のエントリなら entryPath を持つ。 */
export interface PreviewItemTarget {
  connectionId: string
  bucket: string
  key: string
  entryPath?: string
}

/**
 * ピンとデッキのトラックの ID。同じファイルを二重に積まないための比較と、積んであるかの判定に使う。
 * '|' は S3 のキーに現れないので、区切りが衝突しない。
 */
export function previewItemId({ connectionId, bucket, key, entryPath }: PreviewItemTarget): string {
  return [connectionId, bucket, key, entryPath ?? ''].join('|')
}
