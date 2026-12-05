import type { TarEntry, TarPreviewCallbacks, TarPreviewProgress } from './tar-preview-stream'

// 読み込み中の tar の一覧のページの進み具合を、同じページを開いたすべての画面へ届ける。
// 一覧のキャッシュ (TTLCache) は、読み込み中の Promise を使い回す。そのため、あとから同じページを開いた画面
// (StrictMode の二重の effect、ドロワーとピンのカードで同じ tar を開いたとき) には進み具合のコールバックが
// 届かず、終わるまで「接続中… 0件」のまま待たされる。読み込みごとに受け手を持ち、あとから来た受け手には
// それまでの進み具合を渡してから続きを届ける。

interface TarPageLoad {
  receivers: Set<TarPreviewCallbacks>
  mode: 'range' | 'stream' | null
  entries: TarEntry[]
  progress: TarPreviewProgress | null
}

const loadsByPageKey = new Map<string, TarPageLoad>()

/** 同じページを読み込み中なら、それまでの進み具合を渡し、続きも届くよう受け手に加える。 */
export function joinTarPageLoad(pageKey: string, callbacks: TarPreviewCallbacks): void {
  const load = loadsByPageKey.get(pageKey)
  if (!load) return
  if (load.mode) callbacks.onMode?.(load.mode)
  for (const entry of load.entries) callbacks.onEntry?.(entry)
  if (load.progress) callbacks.onProgress?.(load.progress)
  load.receivers.add(callbacks)
}

/** ページを読み込み、進み具合をこの読み込みの受け手すべてへ届ける。 */
export async function startTarPageLoad<Page>(
  pageKey: string,
  callbacks: TarPreviewCallbacks,
  loadPage: (callbacks: TarPreviewCallbacks) => Promise<Page>,
): Promise<Page> {
  // 同じページの古い読み込みが残っていても (キャッシュを捨てて読み直したとき)、あとから来た受け手は新しいほうに加える。
  const load: TarPageLoad = { receivers: new Set([callbacks]), mode: null, entries: [], progress: null }
  loadsByPageKey.set(pageKey, load)
  try {
    return await loadPage({
      onMode: mode => {
        load.mode = mode
        for (const receiver of load.receivers) receiver.onMode?.(mode)
      },
      onEntry: entry => {
        load.entries.push(entry)
        for (const receiver of load.receivers) receiver.onEntry?.(entry)
      },
      onProgress: progress => {
        load.progress = progress
        for (const receiver of load.receivers) receiver.onProgress?.(progress)
      },
    })
  } finally {
    // キャッシュを捨てて読み直し始めたときは、新しい読み込みのほうを残す。
    if (loadsByPageKey.get(pageKey) === load) loadsByPageKey.delete(pageKey)
  }
}
