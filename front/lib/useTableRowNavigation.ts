import { useCallback, useRef, useState, type KeyboardEvent } from 'react'
import { isListNavigationKey, type ListNavigationKey } from '@mado/design-system/list-navigation'

// 表の行を、表ごと 1 つの Tab の止まり先にまとめる (roving tabindex)。行は ↑↓ Home End で移り、
// Tab で表を抜ける。行ごとに名前や「⋯」で止まると、100 行のページではページャやプレビューまで
// 約 200 回 Tab を押すことになるため。ディレクトリの一覧・バケットの一覧・tar の中身の表で使う。
//
// 行の要素は <tbody> の rows から番号で引く。rowIds の並びは DOM の行の並びと同じにする。
// 行の中の操作 (チェックボックス・「⋯」) は、今の行のものだけを Tab の止まり先にする (呼ぶ側で
// active を見て tabIndex を決める)。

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

/** 行そのもので押したキーか。行の中のメニューやチェックボックスで押したキーは、それぞれが自分で扱う。 */
export function isOwnRowKey(event: KeyboardEvent<HTMLTableRowElement>): boolean {
  return event.target === event.currentTarget
}

/** 行の部品に渡す roving tabindex の props。 */
export interface RowNavigationProps {
  /** Tab で入る行か。この行と、その行の中の操作だけを Tab の止まり先にする。 */
  active: boolean
  onRowFocus: (rowId: string) => void
  /** 行を移るキー (↑↓ Home End) なら扱って true を返す。 */
  onNavigationKey: (event: KeyboardEvent<HTMLTableRowElement>) => boolean
}

interface Options {
  /** 行の ID (表の行と同じ並び)。 */
  rowIds: readonly string[]
  /** ほかに決め手が無いときに Tab で入る行 (プレビューで開いている行など)。 */
  preferredRowId?: string | null
}

export function useTableRowNavigation({ rowIds, preferredRowId = null }: Options) {
  const tbodyRef = useRef<HTMLTableSectionElement>(null)
  // 最後にフォーカスを受けた行。ページを送るなどして一覧から消えたら、preferredRowId か先頭の行を Tab の止まり先にする。
  const [focusedRowId, setFocusedRowId] = useState<string | null>(null)
  // preferredRowId が変わったら (プレビューの前後のボタンで開くファイルを移したなど)、前にフォーカスした行より
  // そちらを優先する。古い行のままだと、Tab で一覧へ戻ったときに開いているファイルと違う行に入る。
  const [lastPreferredRowId, setLastPreferredRowId] = useState(preferredRowId)
  if (lastPreferredRowId !== preferredRowId) {
    setLastPreferredRowId(preferredRowId)
    setFocusedRowId(null)
  }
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
