import { afterEach, describe, expect, it, vi } from 'vitest'
import { api } from './client'

afterEach(() => {
  api.invalidateTarPreview('c', 'b', 'shared.tar.gz')
  vi.unstubAllGlobals()
})

const done = { done: { truncated: false, hasMore: false, offset: 0, limit: 50 } }

/** NDJSON の行を、テストから好きなときに流せる応答。 */
function streamingResponse() {
  let controller!: ReadableStreamDefaultController<Uint8Array>
  const body = new ReadableStream<Uint8Array>({ start(c) { controller = c } })
  const encoder = new TextEncoder()
  return {
    response: new Response(body),
    send: (record: unknown) => controller.enqueue(encoder.encode(JSON.stringify(record) + '\n')),
    close: () => controller.close(),
  }
}

describe('api.tarPreview', () => {
  it('読み込み中の同じページをもう一度開いても、取り直さずに、あとの呼び出しにも進み具合が届く', async () => {
    const stream = streamingResponse()
    vi.stubGlobal('fetch', vi.fn(async () => stream.response))
    const page = { connectionId: 'c', bucket: 'b', key: 'shared.tar.gz', limit: 50, offset: 0 }
    const firstEntries = vi.fn()
    const first = api.tarPreview({ ...page, onEntry: firstEntries })
    stream.send({ mode: 'stream' })
    stream.send({ entry: { name: 'a.txt', size: 1, type: 'file' } })
    await vi.waitFor(() => expect(firstEntries).toHaveBeenCalledTimes(1))

    // StrictMode の二重の effect や、ドロワーとピンのカードで同じ tar を開いたときの、あとの呼び出し。
    const laterEntries = vi.fn()
    const laterProgress = vi.fn()
    const later = api.tarPreview({ ...page, onEntry: laterEntries, onProgress: laterProgress })
    expect(laterEntries).toHaveBeenCalledTimes(1)

    stream.send({ entry: { name: 'b.txt', size: 2, type: 'file' } })
    stream.send({ progress: { bytes: 2048, totalBytes: 4096 } })
    stream.send(done)
    stream.close()
    const [firstPage, laterPage] = await Promise.all([first, later])

    expect(laterEntries).toHaveBeenCalledTimes(2)
    expect(laterProgress).toHaveBeenCalledWith({ bytes: 2048, totalBytes: 4096 })
    expect(laterPage).toBe(firstPage)
    expect(fetch).toHaveBeenCalledOnce()
  })

  it('読み込み済みのページを開き直したときは、キャッシュの値を返し、進み具合を二度届けない', async () => {
    const stream = streamingResponse()
    vi.stubGlobal('fetch', vi.fn(async () => stream.response))
    const page = { connectionId: 'c', bucket: 'b', key: 'shared.tar.gz', limit: 50, offset: 0 }
    const loading = api.tarPreview(page)
    stream.send({ entry: { name: 'a.txt', size: 1, type: 'file' } })
    stream.send(done)
    stream.close()
    await loading

    const reopenedEntries = vi.fn()
    await api.tarPreview({ ...page, onEntry: reopenedEntries })
    expect(reopenedEntries).not.toHaveBeenCalled()
    expect(fetch).toHaveBeenCalledOnce()
  })
})
