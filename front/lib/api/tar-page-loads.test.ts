import { describe, expect, it, vi } from 'vitest'
import type { TarPreviewCallbacks } from './tar-preview-stream'
import { joinTarPageLoad, startTarPageLoad } from './tar-page-loads'

/** 読み込みの進み具合を、テストから好きなときに流せる読み込み。 */
function controllablePageLoad() {
  let streamed: TarPreviewCallbacks = {}
  let finish: (page: string) => void = () => {}
  const loadPage = (callbacks: TarPreviewCallbacks) => {
    streamed = callbacks
    return new Promise<string>(resolve => { finish = resolve })
  }
  return { loadPage, stream: () => streamed, finish: (page: string) => finish(page) }
}

function receiver() {
  return { onMode: vi.fn(), onEntry: vi.fn(), onProgress: vi.fn() }
}

describe('tar の一覧のページの読み込みの進み具合', () => {
  it('読み込み中のページにあとから加わった受け手にも、それまでの進み具合を渡してから続きを届ける', async () => {
    const page = controllablePageLoad()
    const first = receiver()
    const loading = startTarPageLoad('tar|c|b|a.tar.gz|0|50', first, page.loadPage)
    page.stream().onMode?.('stream')
    page.stream().onEntry?.({ name: 'a.txt', size: 1, type: 'file' })
    page.stream().onProgress?.({ bytes: 100 })

    const later = receiver()
    joinTarPageLoad('tar|c|b|a.tar.gz|0|50', later)
    expect(later.onMode).toHaveBeenCalledWith('stream')
    expect(later.onEntry).toHaveBeenCalledWith({ name: 'a.txt', size: 1, type: 'file' })
    expect(later.onProgress).toHaveBeenCalledWith({ bytes: 100 })

    page.stream().onEntry?.({ name: 'b.txt', size: 2, type: 'file' })
    expect(first.onEntry).toHaveBeenCalledTimes(2)
    expect(later.onEntry).toHaveBeenCalledTimes(2)

    page.finish('done')
    expect(await loading).toBe('done')
  })

  it('読み込みが終わったページや別のページには加わらない', async () => {
    const page = controllablePageLoad()
    const loading = startTarPageLoad('tar|c|b|a.tar|0|50', receiver(), page.loadPage)
    page.finish('done')
    await loading

    const later = receiver()
    joinTarPageLoad('tar|c|b|a.tar|0|50', later)
    joinTarPageLoad('tar|c|b|a.tar|50|50', later)
    page.stream().onProgress?.({ bytes: 1 })
    expect(later.onProgress).not.toHaveBeenCalled()
  })

  it('同じページを読み直し始めたら、あとから来た受け手は新しい読み込みに加わり、古い読み込みの続きは届かない', async () => {
    const stale = controllablePageLoad()
    const staleLoading = startTarPageLoad('tar|c|b|a.tar|0|50', receiver(), stale.loadPage)
    const fresh = controllablePageLoad()
    const freshLoading = startTarPageLoad('tar|c|b|a.tar|0|50', receiver(), fresh.loadPage)

    const later = receiver()
    joinTarPageLoad('tar|c|b|a.tar|0|50', later)
    stale.stream().onEntry?.({ name: 'old.txt', size: 1, type: 'file' })
    fresh.stream().onEntry?.({ name: 'new.txt', size: 1, type: 'file' })
    expect(later.onEntry.mock.calls).toEqual([[{ name: 'new.txt', size: 1, type: 'file' }]])

    // 古い読み込みが先に終わっても、新しい読み込みには加われる。
    stale.finish('old')
    await staleLoading
    const last = receiver()
    joinTarPageLoad('tar|c|b|a.tar|0|50', last)
    expect(last.onEntry).toHaveBeenCalledWith({ name: 'new.txt', size: 1, type: 'file' })
    fresh.finish('new')
    await freshLoading
  })
})
