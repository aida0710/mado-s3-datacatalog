import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { useExtensionToggle } from './useExtensionToggle'

const STORAGE_KEY = 'test.toggle'

afterEach(() => localStorage.clear())

describe('useExtensionToggle', () => {
  it('切り替えた値を拡張子ごとに覚え、同じ拡張子の別のファイルでも使う', () => {
    const first = renderHook(() => useExtensionToggle({ storageKey: STORAGE_KEY, fileName: 'a/long.json' }))
    expect(first.result.current.on).toBe(false)
    act(() => first.result.current.toggle())
    expect(first.result.current.on).toBe(true)

    const sameExtension = renderHook(() => useExtensionToggle({ storageKey: STORAGE_KEY, fileName: 'b/other.json' }))
    expect(sameExtension.result.current.on).toBe(true)
    const otherExtension = renderHook(() => useExtensionToggle({ storageKey: STORAGE_KEY, fileName: 'b/notes.txt' }))
    expect(otherExtension.result.current.on).toBe(false)
  })

  it('拡張子の大文字・小文字が違うだけのファイルでは、同じ値を使う', () => {
    const upper = renderHook(() => useExtensionToggle({ storageKey: STORAGE_KEY, fileName: 'a/LONG.JSON' }))
    act(() => upper.result.current.toggle())
    const lower = renderHook(() => useExtensionToggle({ storageKey: STORAGE_KEY, fileName: 'b/other.json' }))
    expect(lower.result.current.on).toBe(true)
  })

  it('別の拡張子のファイルに変わったら、そのファイルの拡張子で覚えた値に戻す', () => {
    const { result, rerender } = renderHook(
      ({ fileName }) => useExtensionToggle({ storageKey: STORAGE_KEY, fileName }),
      { initialProps: { fileName: 'x.json' } },
    )
    act(() => result.current.toggle())
    rerender({ fileName: 'y.txt' })
    expect(result.current.on).toBe(false)
    rerender({ fileName: 'z.json' })
    expect(result.current.on).toBe(true)
  })

  it('保存した値が壊れていても、切り替えていないものとして開く', () => {
    localStorage.setItem(STORAGE_KEY, '{not json')
    const { result } = renderHook(() => useExtensionToggle({ storageKey: STORAGE_KEY, fileName: 'x.json' }))
    expect(result.current.on).toBe(false)
    act(() => result.current.toggle())
    expect(result.current.on).toBe(true)
  })
})
