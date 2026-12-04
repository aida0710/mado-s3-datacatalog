import { useCallback, useEffect, useState, type Dispatch, type SetStateAction } from 'react'

// 「クリア」「全部外す」のあと「元に戻す」を出しておく長さ。通知を読んでから押すまでに足りるよう、
// 画面の通知でよく使われる 5〜10 秒の中ほどにする。
export const UNDO_WINDOW_MS = 8000

export interface UndoableClear {
  /** 一覧を空にし、UNDO_WINDOW_MS の間だけ元に戻せるようにする。 */
  clear(): void
  /** 空にした一覧を戻す。空にしたあとに積んだものは残す。 */
  undo(): void
  /** 元に戻せる件数。戻せないときは 0。 */
  undoableCount: number
}

/**
 * 一覧をまとめて空にする操作を、しばらく元に戻せるようにする。確認のダイアログを挟まずに済ませ、
 * 押し間違えたときだけ戻せばよいようにするため。ピンとデッキのトラックで同じものを使う。
 */
export function useUndoableClear<Item extends { id: string }>(
  items: Item[],
  setItems: Dispatch<SetStateAction<Item[]>>,
): UndoableClear {
  const [clearedItems, setClearedItems] = useState<Item[] | null>(null)

  useEffect(() => {
    if (clearedItems == null) return
    const timer = setTimeout(() => setClearedItems(null), UNDO_WINDOW_MS)
    return () => clearTimeout(timer)
  }, [clearedItems])

  const clear = useCallback(() => {
    if (items.length === 0) return
    setClearedItems(items)
    setItems([])
  }, [items, setItems])

  const undo = useCallback(() => {
    if (clearedItems == null) return
    setItems(current => [...clearedItems, ...current.filter(item => !clearedItems.some(cleared => cleared.id === item.id))])
    setClearedItems(null)
  }, [clearedItems, setItems])

  return { clear, undo, undoableCount: clearedItems?.length ?? 0 }
}
