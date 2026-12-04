import { createContext, useCallback, useContext, useMemo, type ReactNode } from 'react'
import { useAuth } from './auth-context'
import { previewItemId, PreviewItemTargetSchema } from './previewItemId'
import { useSessionStoredList } from './useSessionStoredList'
import { useUndoableClear } from './useUndoableClear'

export interface PinnedItem {
  id: string          // connectionId|bucket|key|entryPath?? '' (重複ピンは無視)
  connectionId: string
  bucket: string
  key: string         // tar 内エントリの場合は tar のキー
  entryPath?: string  // tar 内エントリのパス
}

interface PinnedPreviewsApi {
  pins: PinnedItem[]
  addPin(item: Omit<PinnedItem, 'id'>): void
  removePin(id: string): void
  /** 全部外す。しばらくは undoClearPins で戻せる。 */
  clearPins(): void
  undoClearPins(): void
  /** 全部外したあと、まだ戻せるピンの数。戻せないときは 0。 */
  clearedPinCount: number
}

const Ctx = createContext<PinnedPreviewsApi | null>(null)

// 再読み込みのあとに戻すピン。ID は保存したものを信じず、指すファイルから作り直す。
const StoredPinSchema = PreviewItemTargetSchema.transform(target => ({ ...target, id: previewItemId(target) }))
// 利用者ごとに分ける (同じタブで別の利用者に切り替わっても、前の利用者のピンを出さない)。
const PINS_STORAGE_KEY_PREFIX = 'mado.dock.pins'

// playerDeck.tsx と同型。ルーティングの外 (App、PlayerDeckProvider の隣) に置く。
// ディレクトリ移動を跨いで残り、再読み込みしても同じタブなら戻る。
export function PinnedPreviewsProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  const [pins, setPins] = useSessionStoredList<PinnedItem>({
    storageKey: user ? `${PINS_STORAGE_KEY_PREFIX}.${user.id}` : null,
    itemSchema: StoredPinSchema,
  })
  const addPin = useCallback((item: Omit<PinnedItem, 'id'>) => {
    const id = previewItemId(item)
    setPins(cur => (cur.some(p => p.id === id) ? cur : [...cur, { ...item, id }]))
  }, [setPins])
  const removePin = useCallback((id: string) => {
    setPins(cur => cur.filter(p => p.id !== id))
  }, [setPins])
  const undoableClear = useUndoableClear(pins, setPins)
  const api = useMemo(
    () => ({
      pins, addPin, removePin,
      clearPins: undoableClear.clear,
      undoClearPins: undoableClear.undo,
      clearedPinCount: undoableClear.undoableCount,
    }),
    [pins, addPin, removePin, undoableClear.clear, undoableClear.undo, undoableClear.undoableCount],
  )
  return <Ctx.Provider value={api}>{children}</Ctx.Provider>
}

// Provider 外で使われたときのフォールバック (usePlayerDeck と同じ理由・同じ形)。
const NOOP_PINS: PinnedPreviewsApi = {
  pins: [],
  addPin: () => {},
  removePin: () => {},
  clearPins: () => {},
  undoClearPins: () => {},
  clearedPinCount: 0,
}

// eslint-disable-next-line react-refresh/only-export-components
export function usePinnedPreviews(): PinnedPreviewsApi {
  return useContext(Ctx) ?? NOOP_PINS
}
