import { afterEach, describe, expect, it, vi } from 'vitest'
import { api } from './client'

afterEach(() => vi.restoreAllMocks())

// 指定チャンクを順に流す ReadableStream もどき。cancel の呼び出しを記録する。
function streamOf(chunks: number[][]) {
  let i = 0
  const cancel = vi.fn(async () => {})
  return {
    cancel,
    body: {
      getReader: () => ({
        read: async () => {
          const chunk = chunks[i++]
          return chunk ? { done: false, value: new Uint8Array(chunk) } : { done: true, value: undefined }
        },
        cancel,
      }),
    },
  }
}

function res(chunks: number[][], init: { ok?: boolean; status?: number; statusText?: string; headers?: Record<string, string> } = {}) {
  const s = streamOf(chunks)
  return {
    fake: {
      ok: init.ok ?? true,
      status: init.status ?? 200,
      statusText: init.statusText ?? 'OK',
      headers: new Headers(init.headers),
      body: s.body,
      json: async () => ({}),
    } as unknown as Response,
    cancel: s.cancel,
  }
}

describe('api.readHead', () => {
  it('maxBytes で打ち切り、残りのストリームを cancel する', async () => {
    const { fake, cancel } = res([[1, 2, 3], [4, 5, 6], [7, 8, 9]])
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(fake)

    const head = await api.readHead('/x', 4)

    expect([...head.bytes]).toEqual([1, 2, 3, 4])
    // 上限より多く届いたので、続きがあると分かる。
    expect(head.truncated).toBe(true)
    expect(cancel).toHaveBeenCalled()
  })

  it('maxBytes 未満のレスポンスは done まで読む', async () => {
    const { fake } = res([[1, 2], [3]])
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(fake)

    const head = await api.readHead('/x', 1024)

    expect([...head.bytes]).toEqual([1, 2, 3])
    expect(head.truncated).toBe(false)
  })

  it('空レスポンスは空の Uint8Array', async () => {
    const { fake } = res([])
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(fake)

    expect((await api.readHead('/x', 1024)).bytes.length).toBe(0)
  })

  it('total が maxBytes ちょうどでも打ち切り、cancel する', async () => {
    const { fake, cancel } = res([[1, 2, 3]])
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(fake)

    const head = await api.readHead('/x', 3)

    expect([...head.bytes]).toEqual([1, 2, 3])
    // ちょうどの長さで読むのをやめたときは、続きがあるかは API のヘッダーで決まる (ここでは無い)。
    expect(head.truncated).toBe(false)
    expect(cancel).toHaveBeenCalled()
  })

  it('res.body が無い環境でも maxBytes で切る', async () => {
    const fake = {
      ok: true,
      statusText: 'OK',
      headers: new Headers(),
      body: null,
      arrayBuffer: async () => new Uint8Array([1, 2, 3, 4, 5]).buffer,
      json: async () => ({}),
    } as unknown as Response
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(fake)

    const head = await api.readHead('/x', 3)

    expect([...head.bytes]).toEqual([1, 2, 3])
    expect(head.truncated).toBe(true)
  })

  it('API のヘッダーから、先頭だけを返したことと全体の大きさを読む', async () => {
    const { fake } = res([[1, 2]], { headers: { 'X-Preview-Truncated': '1', 'X-Preview-Total-Bytes': '204800' } })
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(fake)

    expect(await api.readHead('/x', 1024)).toEqual({ bytes: new Uint8Array([1, 2]), truncated: true, totalBytes: 204800 })
  })

  it('ちょうど上限で読むのをやめても、全体の大きさのほうが大きければ続きがあるとする', async () => {
    const { fake } = res([[1, 2, 3], [4, 5]], { headers: { 'X-Preview-Total-Bytes': '5' } })
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(fake)

    expect(await api.readHead('/x', 3)).toEqual({ bytes: new Uint8Array([1, 2, 3]), truncated: true, totalBytes: 5 })
  })

  it('全体の大きさのヘッダーが数でないときは、分からないものとして null にする', async () => {
    const { fake } = res([[1]], { headers: { 'X-Preview-Total-Bytes': 'unknown' } })
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(fake)

    expect((await api.readHead('/x', 1024)).totalBytes).toBeNull()
  })

  it('4xx / 5xx は statusText で throw する', async () => {
    const { fake } = res([], { ok: false, status: 404, statusText: 'Not Found' })
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(fake)

    await expect(api.readHead('/x', 1024)).rejects.toThrow('HTTP 404 Not Found')
  })

  it('エラー body に error があればそれを使う', async () => {
    const fake = {
      ok: false,
      status: 413,
      statusText: 'Payload Too Large',
      json: async () => ({ error: 'entry exceeds preview limit', code: 'preview_limit_exceeded', limitBytes: 1024 }),
    } as unknown as Response
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(fake)

    await expect(api.readHead('/x', 1024)).rejects.toThrow('entry exceeds preview limit')
  })
})
