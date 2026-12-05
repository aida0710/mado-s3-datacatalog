/**
 * ファイル名の拡張子 (パスの最後の名前の、最後の「.」より後ろ)。大文字・小文字はそのまま返す。
 * 拡張子が無ければ空文字。「.gitignore」のように先頭の「.」しか無い名前は、拡張子ではなく名前として扱う。
 */
export function fileExtension(fileName: string): string {
  const name = fileName.split('/').pop() ?? ''
  const dot = name.lastIndexOf('.')
  return dot > 0 ? name.slice(dot + 1) : ''
}
