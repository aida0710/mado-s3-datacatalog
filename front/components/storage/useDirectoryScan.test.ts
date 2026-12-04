import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useDirectoryScan } from './useDirectoryScan'

vi.mock('../../lib/api/client', () => ({
  api: {
    latestScan: vi.fn(),
    startScan: vi.fn(),
    getJob: vi.fn(),
    cancelJob: vi.fn(() => Promise.resolve()),
  },
}))

import { api } from '../../lib/api/client'

const mock = (fn: unknown): ReturnType<typeof vi.fn> => fn as ReturnType<typeof vi.fn>

function resultOf(objectCount: number) {
  return { objectCount, totalBytes: objectCount * 10, children: [], extensions: [], partial: false }
}

/** 呼び出し側から解決を決められる Promise。応答が届く順番を入れ替えるのに使う。 */
function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>(r => { resolve = r })
  return { promise, resolve }
}

afterEach(() => vi.clearAllMocks())

describe('useDirectoryScan', () => {
  it('別のディレクトリへ移ったら、前のディレクトリの結果を出さず、遅れて届いた前の応答も捨てる', async () => {
    const first = deferred<unknown>()
    mock(api.latestScan)
      .mockReturnValueOnce(first.promise)
      .mockResolvedValueOnce({ id: 2, status: 'done', result: resultOf(20), finishedAt: null })
    const { result, rerender } = renderHook(({ prefix }) => useDirectoryScan('c1', 'b1', prefix), {
      initialProps: { prefix: 'a/' },
    })
    rerender({ prefix: 'b/' })
    await waitFor(() => expect(result.current.result?.objectCount).toBe(20))

    await act(async () => first.resolve({ id: 1, status: 'done', result: resultOf(10), finishedAt: null }))
    expect(result.current.result?.objectCount).toBe(20)
  })

  it('保存済みの結果を引き終える前に走査を始めても、走査中のまま前回の結果を足す', async () => {
    const latest = deferred<unknown>()
    mock(api.latestScan).mockReturnValueOnce(latest.promise)
    mock(api.startScan).mockResolvedValue({ jobId: 9 })
    mock(api.getJob).mockResolvedValue({ id: 9, status: 'running', progress: { kind: 'count', done: 3 } })
    const { result } = renderHook(() => useDirectoryScan('c1', 'b1', 'p/'))

    act(() => result.current.start())
    await act(async () => latest.resolve({ id: 1, status: 'done', result: resultOf(10), finishedAt: '2026-08-18T07:00:00.000Z' }))

    expect(result.current.running).toBe(true)
    expect(result.current.result?.objectCount).toBe(10)
    await waitFor(() => expect(result.current.scannedCount).toBe(3))
  })

  it('最新のジョブが失敗なら、未走査ではなく失敗の理由を持つ', async () => {
    mock(api.latestScan).mockResolvedValue({ id: 3, status: 'error', result: null, error: 'storage service error' })
    const { result } = renderHook(() => useDirectoryScan('c1', 'b1', 'p/'))
    await waitFor(() => expect(result.current.loaded).toBe(true))
    expect(result.current.error).toBe('storage service error')
    expect(result.current.result).toBeNull()
  })

  it('走査を始められなかったら、走査中を下ろして理由を持つ', async () => {
    mock(api.latestScan).mockResolvedValue(null)
    mock(api.startScan).mockRejectedValue(new Error('scan is disabled for this connection'))
    const { result } = renderHook(() => useDirectoryScan('c1', 'b1', 'p/'))
    await waitFor(() => expect(result.current.loaded).toBe(true))

    await act(async () => result.current.start())
    expect(result.current.running).toBe(false)
    expect(result.current.error).toBe('scan is disabled for this connection')
  })
})
