// StorageBrowser の一覧の状態: 検索語・再帰・表示中のページ・訪問したページの cursor・読み込みと失敗。
import type { z } from 'zod'
import type { StorageList } from '../../lib/api/types'
import type { ListingFailure } from './listingFailure'

export type ListPage = z.infer<typeof StorageList>
// 各ページを読むときに渡した cursor。最初のページは undefined。
export type Cursor = string | undefined

export interface StorageBrowserState {
  q: string
  submittedQ: string
  recursive: boolean
  page: ListPage | null
  history: Cursor[]
  // 訪問したページごとの件数。何件目からかを出すのに使う (S3 は総数を返さない)。
  pageEntryCounts: number[]
  pageIdx: number
  loading: boolean
  failure: ListingFailure | null
  // 期限切れキャッシュを表示したまま裏で再取得中 (stale-while-revalidate)。
  // loading とは別軸: 画面には既にデータが出ているので操作は止めない。
  revalidating: boolean
  // 再読み込み中。表示中のページを残したまま 1 ページ目を取り直し、届いたら差し替える。
  refreshing: boolean
}

export type StorageBrowserAction =
  | { type: 'setQ'; q: string }
  | { type: 'submitQuery'; q: string }
  | { type: 'setRecursive'; r: boolean }
  | { type: 'identityReset' }
  | { type: 'refreshStart' }
  | { type: 'startGoto'; idx: number }
  | { type: 'startNext'; cursor: Cursor }
  | { type: 'loadOk'; page: ListPage }
  | { type: 'loadErr'; failure: ListingFailure }
  | { type: 'revalidateStart' }
  | { type: 'revalidateEnd' }

export const initialStorageBrowserState: StorageBrowserState = {
  q: '',
  submittedQ: '',
  recursive: false,
  page: null,
  history: [undefined],
  pageEntryCounts: [],
  pageIdx: 0,
  loading: true,
  failure: null,
  revalidating: false,
  refreshing: false,
}

function entryCount(page: ListPage): number {
  return page.directories.length + page.files.length
}

// 検索語・再帰・cursorを切り替えたらpageも消す。旧pageを残すと、新しいscopeのcache時刻と
// 古い一覧が同時に表示され、前の状態を引き継いだように見えるため。
// 再読み込みだけは同じ場所の取り直しなので、表示中のページを取得時刻ごと残す。
export function storageBrowserReducer(s: StorageBrowserState, a: StorageBrowserAction): StorageBrowserState {
  switch (a.type) {
    case 'setQ':
      return { ...s, q: a.q }
    case 'submitQuery':
      return { ...s, submittedQ: a.q }
    case 'setRecursive':
      return { ...s, recursive: a.r }
    case 'identityReset':
      return {
        ...s, page: null, history: [undefined], pageEntryCounts: [], pageIdx: 0,
        loading: true, failure: null, revalidating: false, refreshing: false,
      }
    case 'refreshStart':
      return { ...s, loading: true, failure: null, revalidating: false, refreshing: true }
    // 再読み込みの途中でページを移ったら、再読み込みの応答は捨てる (load の session で弾く) ので refreshing も下ろす。
    case 'startGoto':
      return { ...s, page: null, pageIdx: a.idx, loading: true, failure: null, revalidating: false, refreshing: false }
    case 'startNext':
      return {
        ...s, page: null, history: [...s.history, a.cursor], pageIdx: s.pageIdx + 1,
        loading: true, failure: null, revalidating: false, refreshing: false,
      }
    case 'loadOk': {
      // stale の可能性があるので revalidating はここでは触らない
      if (s.refreshing) {
        return { ...s, page: a.page, history: [undefined], pageEntryCounts: [entryCount(a.page)], pageIdx: 0, loading: false, refreshing: false }
      }
      const pageEntryCounts = [...s.pageEntryCounts]
      pageEntryCounts[s.pageIdx] = entryCount(a.page)
      return { ...s, page: a.page, pageEntryCounts, loading: false }
    }
    case 'loadErr':
      return { ...s, failure: a.failure, loading: false, revalidating: false, refreshing: false }
    case 'revalidateStart':
      return { ...s, revalidating: true }
    // 成否にかかわらず表示中の内容は残し、再取得中の表示だけ終了する。
    case 'revalidateEnd':
      return { ...s, revalidating: false }
  }
}

/** 表示中のページの最初の行が、ディレクトリの先頭から何件目か (1 始まり)。 */
export function firstEntryNumber(s: Pick<StorageBrowserState, 'pageEntryCounts' | 'pageIdx'>): number {
  return s.pageEntryCounts.slice(0, s.pageIdx).reduce((sum, count) => sum + count, 0) + 1
}
