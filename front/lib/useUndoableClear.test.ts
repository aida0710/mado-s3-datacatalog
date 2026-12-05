import { act, renderHook } from '@testing-library/react'
import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import { useUndoableClear } from './useUndoableClear'

interface Item { id: string }

function useClearableList(initial: Item[]) {
  const [items, setItems] = useState(initial)
  return { items, setItems, ...useUndoableClear(items, setItems) }
}

describe('useUndoableClear', () => {
  it('元に戻すと、空にしたあとに積んだものを残したまま、空にした一覧を前に戻す', () => {
    const { result } = renderHook(() => useClearableList([{ id: 'a' }, { id: 'b' }]))
    act(() => result.current.clear())
    expect(result.current.undoableCount).toBe(2)
    act(() => result.current.setItems([{ id: 'c' }, { id: 'a' }]))
    act(() => result.current.undo())
    expect(result.current.items.map(item => item.id)).toEqual(['a', 'b', 'c'])
    expect(result.current.undoableCount).toBe(0)
  })

  it('空のときは何もしない (戻すものが無いのに「元に戻す」を出さない)', () => {
    const { result } = renderHook(() => useClearableList([]))
    act(() => result.current.clear())
    expect(result.current.undoableCount).toBe(0)
  })
})
