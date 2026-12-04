import { useCallback, useRef, useState, type KeyboardEvent } from 'react'
import { isListNavigationKey, type ListNavigationKey } from '@mado/design-system/list-navigation'

// 一覧の行を、表ごと 1 つの Tab の止まり先にまとめる (roving tabindex)。行は ↑↓ Home End で移り、
// Tab で表を抜ける。行ごとに名前と「⋯」で止まると、100 行のページではページャやプレビューまで
// 約 200 回 Tab を押すことになるため。
//
// 行の要素は <tbody> の rows から番号で引く。rowIds の並びは DOM の行の並びと同じにする
// (EntryTable がディレクトリ、ファイルの順に同じ並びで描く)。

/**
 * キーを押したあとの行の番号。キーの種類はメニューと同じ (デザインシステムの listNavigation) だが、
 * 表は端で止める。長い一覧で末尾から先頭へ回り込むと、今どこにいるかを見失うため。
 */
export function nextRowIndex({ current, key, count }: {
  current: number
  key: ListNavigationKey
  count: number
}): number {
  switch (key) {
    case 'Home':
      return 0
    case 'End':
      return count - 1
    case 'ArrowDown':
      return Math.min(current + 1, count - 1)
    case 'ArrowUp':
      return Math.max(current - 1, 0)
  }
}

interface Options {
  /** 行の ID (ディレクトリは prefix、ファイルはキー)。表の行と同じ並び。 */
  rowIds: string[]
  /** ほかに決め手が無いときに Tab で入る行 (プレビューで開いている行)。 */
  preferredRowId: string | null
}

export function useEntryRowNavigation({ rowIds, preferredRowId }: Options) {
  const tbodyRef = useRef<HTMLTableSectionElement>(null)
  // 最後にフォーカスを受けた行。ページを送るなどして一覧から消えたら、開いている行か先頭の行を Tab の止まり先にする。
  const [focusedRowId, setFocusedRowId] = useState<string | null>(null)
  const activeRowId = [focusedRowId, preferredRowId].find(id => id != null && rowIds.includes(id))
    ?? rowIds[0]
    ?? null

  /** 行を移るキーなら、移った先の行へフォーカスを移して番号を返す。ほかのキーなら null。 */
  const moveFocus = useCallback((event: KeyboardEvent<HTMLTableRowElement>): number | null => {
    const rows = tbodyRef.current?.rows
    if (!rows || !isListNavigationKey(event.key)) return null
    event.preventDefault()
    const next = nextRowIndex({ current: event.currentTarget.sectionRowIndex, key: event.key, count: rows.length })
    rows[next]?.focus()
    return next
  }, [])

  return { tbodyRef, activeRowId, onRowFocus: setFocusedRowId, moveFocus }
}
