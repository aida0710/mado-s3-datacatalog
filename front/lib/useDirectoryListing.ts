import { useCallback, useEffect, useReducer, useRef } from 'react'
import type { z } from 'zod'
import { api } from './api/client'
import type { StorageFile } from './api/types'

type StorageFileEntry = z.infer<typeof StorageFile>

/** 取得の対象。prefix はディレクトリに絞り込みの文字を足したもの (S3 の前方一致)。 */
export interface DirectoryListingTarget {
  connectionId: string
  bucket: string
  prefix: string
}

interface ListingState {
  /** 今の内容がどの対象のものか。対象を変えた直後に、前の対象の内容を出さないため。 */
  scope: string
  /** 1 ページ目から読み直すたびに増やす番号。読み直す前に頼んだページの応答を足さないため
   *  (開発時の StrictMode で effect が 2 回走ると、同じ 1 ページ目が 2 回届く)。 */
  generation: number
  directories: string[]
  files: StorageFileEntry[]
  nextCursor: string | null
  loading: boolean
  error: string | null
}

type ListingAction =
  | { type: 'restart'; scope: string; generation: number }
  | { type: 'loadingMore' }
  | { type: 'loaded'; generation: number; page: { directories: string[]; files: StorageFileEntry[]; nextCursor: string | null } }
  | { type: 'failed'; generation: number; error: string }

const EMPTY_LISTING: ListingState = {
  scope: '', generation: 0, directories: [], files: [], nextCursor: null, loading: true, error: null,
}

function reducer(state: ListingState, action: ListingAction): ListingState {
  switch (action.type) {
    case 'restart':
      return { ...EMPTY_LISTING, scope: action.scope, generation: action.generation }
    case 'loadingMore':
      return { ...state, loading: true, error: null }
    case 'loaded':
      if (action.generation !== state.generation) return state
      return {
        ...state,
        directories: [...state.directories, ...action.page.directories],
        files: [...state.files, ...action.page.files],
        nextCursor: action.page.nextCursor,
        loading: false,
      }
    case 'failed':
      if (action.generation !== state.generation) return state
      return { ...state, loading: false, error: action.error }
  }
}

/**
 * ディレクトリの直下の一覧を 1 ページ目から読み、loadMore で続きのページを後ろに足していく。
 * README の編集画面の左の一覧のように、ページを切り替えずに続けて見せる所で使う。
 */
export function useDirectoryListing({ connectionId, bucket, prefix }: DirectoryListingTarget) {
  const scope = JSON.stringify([connectionId, bucket, prefix])
  const [state, dispatch] = useReducer(reducer, EMPTY_LISTING)
  const generationRef = useRef(0)
  // 読み込み中の続きを二重に頼まない。state の loading は描画が済むまで古いので、ref で持つ。
  const pendingCursorRef = useRef<string | null>(null)

  const requestPage = useCallback((generation: number, cursor: string | undefined) => {
    api.list({ connectionId, bucket, prefix, cursor, recursive: false })
      .then(page => dispatch({ type: 'loaded', generation, page }))
      .catch((error: unknown) => dispatch({ type: 'failed', generation, error: (error as Error).message }))
      .finally(() => { if (pendingCursorRef.current === cursor) pendingCursorRef.current = null })
  }, [connectionId, bucket, prefix])

  useEffect(() => {
    const generation = ++generationRef.current
    pendingCursorRef.current = null
    dispatch({ type: 'restart', scope, generation })
    requestPage(generation, undefined)
  }, [scope, requestPage])

  const current = state.scope === scope ? state : { ...EMPTY_LISTING, scope }
  const nextCursor = current.nextCursor
  const loadMore = useCallback(() => {
    if (nextCursor === null || pendingCursorRef.current === nextCursor) return
    pendingCursorRef.current = nextCursor
    dispatch({ type: 'loadingMore' })
    requestPage(generationRef.current, nextCursor)
  }, [nextCursor, requestPage])

  return {
    directories: current.directories,
    files: current.files,
    hasMore: nextCursor !== null,
    loading: current.loading,
    error: current.error,
    loadMore,
  }
}
