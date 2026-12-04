import type { TarEntry } from './api/preview-client'

/** tar の一覧の並び順。アーカイブの中の順 (既定)、名前、サイズの大きい順。 */
export type ArchiveEntryOrder = 'archive' | 'name' | 'size'

export const ARCHIVE_ENTRY_ORDERS: readonly ArchiveEntryOrder[] = ['archive', 'name', 'size']

/** ディレクトリのエントリは開いても中身が無いので、一覧では押せない行にする。 */
export function isDirectoryEntry(entry: TarEntry): boolean {
  return entry.type === 'directory'
}

/**
 * 読み込んだページのエントリを、名前の部分一致 (大文字・小文字を区別しない) で絞り込み、並べ替える。
 * 一覧は API がページごとに返すので、ここで扱えるのは今のページの中だけ。
 */
export function arrangeArchiveEntries(entries: readonly TarEntry[], { query, order }: {
  query: string
  order: ArchiveEntryOrder
}): TarEntry[] {
  const needle = query.trim().toLowerCase()
  const matched = needle ? entries.filter(entry => entry.name.toLowerCase().includes(needle)) : [...entries]
  if (order === 'name') return matched.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
  if (order === 'size') return matched.sort((a, b) => b.size - a.size)
  return matched
}
