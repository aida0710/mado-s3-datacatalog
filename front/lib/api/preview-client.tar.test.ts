import { afterEach, describe, expect, it, vi } from 'vitest'
import { previewClient } from './preview-client'

const page = { connectionId: 'c', bucket: 'example-bucket', key: 'dataset.tar.gz', limit: 50, offset: 0 }
const entryA = { name: 'a.wav', size: 10, type: 'file' }
const entryB = { name: 'b.wav', size: 20, type: 'file' }

/** 行を少しずつ流せる NDJSON の応答。 */
function streamedResponse() {
  let controller!: ReadableStreamDefaultController<Uint8Array>
  const body = new ReadableStream<Uint8Array>({ start(started) { controller = started } })
  const encoder = new TextEncoder()
  return {
    response: new Response(body),
    send: (...records: unknown[]) => controller.enqueue(encoder.encode(records.map(record => `${JSON.stringify(record)}\n`).join(''))),
    close: () => controller.close(),
  }
}

function callbacks() {
  return { onMode: vi.fn(), onEntry: vi.fn(), onProgress: vi.fn() }
}

afterEach(() => {
  previewClient.invalidateTarPreview(page.connectionId, page.bucket, page.key)
  vi.unstubAllGlobals()
})

describe('previewClient.tarPreview', () => {
  it('同じページを読み込んでいる間に開いた2つ目の画面にも、それまでの進み具合を渡し、続きも届ける', async () => {
    const stream = streamedResponse()
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(stream.response))
    const first = callbacks()
    const firstListing = previewClient.tarPreview({ ...page, ...first })
    stream.send({ mode: 'stream' }, { entry: entryA }, { progress: { bytes: 100, totalBytes: 400 } })
    await vi.waitFor(() => expect(first.onProgress).toHaveBeenCalled())

    // ドロワーとピン、StrictMode の再マウントなどで、同じページをもう一度開く。
    const second = callbacks()
    const secondListing = previewClient.tarPreview({ ...page, ...second })
    stream.send({ entry: entryB }, { progress: { bytes: 400, totalBytes: 400 } }, { done: { truncated: false, hasMore: false, offset: 0, limit: 50 } })
    stream.close()

    expect((await secondListing).entries).toEqual([entryA, entryB])
    expect((await firstListing).entries).toEqual([entryA, entryB])
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(second.onMode).toHaveBeenCalledWith('stream')
    expect(second.onEntry.mock.calls).toEqual([[entryA], [entryB]])
    expect(second.onProgress.mock.calls).toEqual([[{ bytes: 100, totalBytes: 400 }], [{ bytes: 400, totalBytes: 400 }]])
    expect(first.onEntry.mock.calls).toEqual([[entryA], [entryB]])
  })

  it('読み込み中に一覧を捨てて開き直した画面には、捨てた読み込みの進み具合を渡さない', async () => {
    const discarded = streamedResponse()
    const reloaded = streamedResponse()
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(discarded.response).mockResolvedValueOnce(reloaded.response))
    const first = callbacks()
    void previewClient.tarPreview({ ...page, ...first }).catch(() => {})
    discarded.send({ mode: 'stream' }, { entry: entryA })
    await vi.waitFor(() => expect(first.onEntry).toHaveBeenCalled())

    previewClient.invalidateTarPreview(page.connectionId, page.bucket, page.key)
    const second = callbacks()
    const secondListing = previewClient.tarPreview({ ...page, ...second })
    reloaded.send({ mode: 'range' }, { entry: entryB }, { done: { truncated: false, hasMore: false, offset: 0, limit: 50 } })
    reloaded.close()

    expect((await secondListing).entries).toEqual([entryB])
    expect(second.onMode.mock.calls).toEqual([['range']])
    expect(second.onEntry.mock.calls).toEqual([[entryB]])
    discarded.close()
  })
})
