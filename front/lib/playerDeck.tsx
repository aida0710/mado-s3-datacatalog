import { createContext, useCallback, useContext, useMemo, type ReactNode } from 'react'
import { z } from 'zod'
import { useAuth } from './auth-context'
import { previewItemId, PreviewItemTargetSchema } from './previewItemId'
import { useSessionStoredList } from './useSessionStoredList'
import { useUndoableClear } from './useUndoableClear'

export interface DeckTrack {
  id: string
  label: string
  connectionId: string
  bucket: string
  key: string
  entryPath?: string
}

interface PlayerDeckApi {
  tracks: DeckTrack[]
  addTrack(t: Omit<DeckTrack, 'id'>): void
  removeTrack(id: string): void
  /** 全部消す。しばらくは undoClear で戻せる。 */
  clear(): void
  undoClear(): void
  /** クリアしたあと、まだ戻せるトラックの数。戻せないときは 0。 */
  clearedTrackCount: number
}

const Ctx = createContext<PlayerDeckApi | null>(null)

// 再読み込みのあとに戻すトラック。再生位置は戻さない。ID は指すファイルから作り直す。
const StoredTrackSchema = PreviewItemTargetSchema.extend({ label: z.string() })
  .transform(track => ({ ...track, id: previewItemId(track) }))
// 利用者ごとに分ける (同じタブで別の利用者に切り替わっても、前の利用者のトラックを出さない)。
const TRACKS_STORAGE_KEY_PREFIX = 'mado.dock.tracks'

// ルーティングの外側 (App) に置く。Storage 内のページ遷移でもデッキは消えず、
// 再読み込みしても同じタブなら戻る。
export function PlayerDeckProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  const [tracks, setTracks] = useSessionStoredList<DeckTrack>({
    storageKey: user ? `${TRACKS_STORAGE_KEY_PREFIX}.${user.id}` : null,
    itemSchema: StoredTrackSchema,
  })
  const addTrack = useCallback((t: Omit<DeckTrack, 'id'>) => {
    const id = previewItemId(t)
    setTracks(cur => (cur.some(x => x.id === id) ? cur : [...cur, { ...t, id }]))
  }, [setTracks])
  const removeTrack = useCallback((id: string) => {
    setTracks(cur => cur.filter(t => t.id !== id))
  }, [setTracks])
  const undoableClear = useUndoableClear(tracks, setTracks)
  const api = useMemo(
    () => ({
      tracks, addTrack, removeTrack,
      clear: undoableClear.clear,
      undoClear: undoableClear.undo,
      clearedTrackCount: undoableClear.undoableCount,
    }),
    [tracks, addTrack, removeTrack, undoableClear.clear, undoableClear.undo, undoableClear.undoableCount],
  )
  return <Ctx.Provider value={api}>{children}</Ctx.Provider>
}

// Provider 外で使われたときのフォールバック。throw すると Provider を知らない
// 文脈 (単体テストや Storybook 的な部分レンダー) で EntryTable 等が丸ごと落ちる
// ため、「何もしないデッキ」に劣化させる。モジュール定数なので参照は安定し、
// useMemo の依存に入れても再計算を起こさない。
const NOOP_DECK: PlayerDeckApi = {
  tracks: [],
  addTrack: () => {},
  removeTrack: () => {},
  clear: () => {},
  undoClear: () => {},
  clearedTrackCount: 0,
}

// Context + hook を同一ファイルに同居させているため react-refresh/only-export-components が
// usePlayerDeck (非コンポーネントの named export) を検出する。ファイル分割すると
// 「playerDeck.tsx から PlayerDeckProvider と usePlayerDeck の両方をエクスポートする」
// という要件(テストの import 元も単一)と衝突するため、この 1 行のみ抑制する。
// eslint-disable-next-line react-refresh/only-export-components
export function usePlayerDeck(): PlayerDeckApi {
  return useContext(Ctx) ?? NOOP_DECK
}
