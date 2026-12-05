import { act, renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { useTableRowNavigation } from './useTableRowNavigation'

describe('useTableRowNavigation', () => {
  it('最後にフォーカスした行を Tab の止まり先にし、無ければ優先の行、それも無ければ先頭にする', () => {
    const { result, rerender } = renderHook(
      ({ rowIds, preferredRowId }: { rowIds: string[]; preferredRowId: string | null }) => useTableRowNavigation({ rowIds, preferredRowId }),
      { initialProps: { rowIds: ['a', 'b', 'c'], preferredRowId: null as string | null } },
    )
    expect(result.current.activeRowId).toBe('a')
    act(() => result.current.onRowFocus('c'))
    expect(result.current.activeRowId).toBe('c')
    // ページを送ってフォーカスした行が消えたら、先頭へ戻る。
    rerender({ rowIds: ['d', 'e'], preferredRowId: null })
    expect(result.current.activeRowId).toBe('d')
  })

  it('優先の行が変わったら (プレビューの前後のボタンで移ったなど)、前にフォーカスした行よりそちらを止まり先にする', () => {
    const { result, rerender } = renderHook(
      ({ preferredRowId }: { preferredRowId: string | null }) => useTableRowNavigation({ rowIds: ['a', 'b', 'c'], preferredRowId }),
      { initialProps: { preferredRowId: 'a' as string | null } },
    )
    act(() => result.current.onRowFocus('c'))
    expect(result.current.activeRowId).toBe('c')
    rerender({ preferredRowId: 'b' })
    expect(result.current.activeRowId).toBe('b')
  })
})
