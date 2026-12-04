import { describe, expect, it } from 'vitest'
import {
  firstEntryNumber, initialStorageBrowserState, storageBrowserReducer, type ListPage, type StorageBrowserState,
} from './storageBrowserState'

function pageOf(names: string[], nextCursor: string | null = null): ListPage {
  return {
    directories: [],
    files: names.map(key => ({ key, size: 1, lastModified: null })),
    nextCursor,
    cache: { fetchedAt: '2026-09-16T00:00:00.000Z', expiresAt: '2026-09-17T00:00:00.000Z', hit: false },
  }
}

function apply(state: StorageBrowserState, ...actions: Parameters<typeof storageBrowserReducer>[1][]): StorageBrowserState {
  return actions.reduce(storageBrowserReducer, state)
}

describe('storageBrowserReducer', () => {
  it('ページを送るたびに件数を覚え、次のページが何件目から始まるかを出せる', () => {
    const onSecondPage = apply(
      initialStorageBrowserState,
      { type: 'loadOk', page: pageOf(['a', 'b', 'c'], 'tok1') },
      { type: 'startNext', cursor: 'tok1' },
      { type: 'loadOk', page: pageOf(['d', 'e']) },
    )
    expect(firstEntryNumber(onSecondPage)).toBe(4)

    const backOnFirstPage = apply(onSecondPage, { type: 'startGoto', idx: 0 }, { type: 'loadOk', page: pageOf(['a', 'b', 'c'], 'tok1') })
    expect(firstEntryNumber(backOnFirstPage)).toBe(1)
  })

  it('再読み込みの間は表示中のページを残し、届いたら 1 ページ目に差し替える', () => {
    const onSecondPage = apply(
      initialStorageBrowserState,
      { type: 'loadOk', page: pageOf(['a'], 'tok1') },
      { type: 'startNext', cursor: 'tok1' },
      { type: 'loadOk', page: pageOf(['b']) },
    )
    const refreshing = apply(onSecondPage, { type: 'refreshStart' })
    expect(refreshing.page).toBe(onSecondPage.page)
    expect(refreshing).toMatchObject({ loading: true, refreshing: true })

    const refreshed = apply(refreshing, { type: 'loadOk', page: pageOf(['a', 'new']) })
    expect(refreshed).toMatchObject({ pageIdx: 0, history: [undefined], pageEntryCounts: [2], loading: false, refreshing: false })
  })

  it('再読み込みの途中で次のページへ送ると、届いたページを 1 ページ目として扱わない', () => {
    const state = apply(
      initialStorageBrowserState,
      { type: 'loadOk', page: pageOf(['a'], 'tok1') },
      { type: 'refreshStart' },
      { type: 'startNext', cursor: 'tok1' },
      { type: 'loadOk', page: pageOf(['b']) },
    )
    expect(state).toMatchObject({ pageIdx: 1, history: [undefined, 'tok1'], refreshing: false })
    expect(firstEntryNumber(state)).toBe(2)
  })

  it('再読み込みに失敗しても、表示中のページは残す', () => {
    const state = apply(
      initialStorageBrowserState,
      { type: 'loadOk', page: pageOf(['a']) },
      { type: 'refreshStart' },
      { type: 'loadErr', failure: { message: 'storage service error', code: 'storage_unavailable', status: 502 } },
    )
    expect(state.page?.files.map(file => file.key)).toEqual(['a'])
    expect(state).toMatchObject({ loading: false, refreshing: false, failure: { code: 'storage_unavailable' } })
  })
})
