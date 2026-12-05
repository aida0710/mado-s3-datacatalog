import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { z } from 'zod'
import { useSessionStoredList } from './useSessionStoredList'

const ItemSchema = z.object({ key: z.string() })
const STORAGE_KEY = 'mado.test.items.user-1'

afterEach(() => sessionStorage.clear())

describe('useSessionStoredList', () => {
  it('変えた一覧を保存し、次に開いたとき (再読み込み) に戻す', () => {
    const first = renderHook(() => useSessionStoredList({ storageKey: STORAGE_KEY, itemSchema: ItemSchema }))
    act(() => first.result.current[1]([{ key: 'a.wav' }]))
    first.unmount()

    const second = renderHook(() => useSessionStoredList({ storageKey: STORAGE_KEY, itemSchema: ItemSchema }))
    expect(second.result.current[0]).toEqual([{ key: 'a.wav' }])
  })

  it('形の合わない保存は戻さずに捨てる', () => {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify([{ name: 'old-format' }]))
    const { result } = renderHook(() => useSessionStoredList({ storageKey: STORAGE_KEY, itemSchema: ItemSchema }))
    expect(result.current[0]).toEqual([])
  })

  it('壊れた JSON も捨てる', () => {
    sessionStorage.setItem(STORAGE_KEY, '{')
    const { result } = renderHook(() => useSessionStoredList({ storageKey: STORAGE_KEY, itemSchema: ItemSchema }))
    expect(result.current[0]).toEqual([])
  })

  it('空にしたら保存も消す', () => {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify([{ key: 'a.wav' }]))
    const { result } = renderHook(() => useSessionStoredList({ storageKey: STORAGE_KEY, itemSchema: ItemSchema }))
    act(() => result.current[1]([]))
    expect(sessionStorage.getItem(STORAGE_KEY)).toBeNull()
  })

  it('保存先が無い (ログインしていない) 間は保存しない', () => {
    const { result } = renderHook(() => useSessionStoredList({ storageKey: null, itemSchema: ItemSchema }))
    act(() => result.current[1]([{ key: 'a.wav' }]))
    expect(sessionStorage.length).toBe(0)
  })
})
