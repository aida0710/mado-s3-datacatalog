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
import { latestScanJobs } from '../../tests/latestScanJobs'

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

const DONE = { id: 1, status: 'done' as const, result: resultOf(10), finishedAt: '2026-08-18T07:00:00.000Z' }
const FAILED = { id: 2, status: 'error' as const, result: null, error: 'storage service error', finishedAt: '2026-08-18T08:00:00.000Z' }

/** 走査の状態のうち、画面に出すもの。開き直す前とあとで比べるのに使う。 */
function shownState(scan: ReturnType<typeof useDirectoryScan>) {
  return { objectCount: scan.result?.objectCount ?? null, running: scan.running, error: scan.error }
}

describe('useDirectoryScan', () => {
  it('別のディレクトリへ移ったら、前のディレクトリの結果を出さず、遅れて届いた前の応答も捨てる', async () => {
    const first = deferred<unknown>()
    mock(api.latestScan)
      .mockReturnValueOnce(first.promise)
      .mockResolvedValueOnce(latestScanJobs({ latestDone: { ...DONE, id: 2, result: resultOf(20) } }))
    const { result, rerender } = renderHook(({ prefix }) => useDirectoryScan('c1', 'b1', prefix), {
      initialProps: { prefix: 'a/' },
    })
    rerender({ prefix: 'b/' })
    await waitFor(() => expect(result.current.result?.objectCount).toBe(20))

    await act(async () => first.resolve(latestScanJobs({ latestDone: DONE })))
    expect(result.current.result?.objectCount).toBe(20)
  })

  it('保存済みの結果を引き終える前に走査を始めても、走査中のまま前回の結果を足す', async () => {
    const latest = deferred<unknown>()
    mock(api.latestScan).mockReturnValueOnce(latest.promise)
    mock(api.startScan).mockResolvedValue({ jobId: 9 })
    mock(api.getJob).mockResolvedValue({ id: 9, status: 'running', progress: { kind: 'count', done: 3 } })
    const { result } = renderHook(() => useDirectoryScan('c1', 'b1', 'p/'))

    act(() => result.current.start())
    await act(async () => latest.resolve(latestScanJobs({ latestDone: DONE })))

    expect(result.current.running).toBe(true)
    expect(result.current.result?.objectCount).toBe(10)
    await waitFor(() => expect(result.current.scannedCount).toBe(3))
  })

  it('初めての走査が失敗していれば、未走査ではなく失敗の理由を持つ', async () => {
    mock(api.latestScan).mockResolvedValue(latestScanJobs({ latestFailure: FAILED }))
    const { result } = renderHook(() => useDirectoryScan('c1', 'b1', 'p/'))
    await waitFor(() => expect(result.current.loaded).toBe(true))
    expect(shownState(result.current)).toEqual({ objectCount: null, running: false, error: 'storage service error' })
  })

  // 再走査の失敗で前回の成功の結果を隠すと、同じ結果から出す見積もりと食い違う。
  it('成功のあとの再走査が失敗していれば、前回の結果を残したまま失敗の理由を持ち、同じ画面で失敗したときと同じになる', async () => {
    mock(api.latestScan).mockResolvedValueOnce(latestScanJobs({ latestDone: DONE }))
    mock(api.startScan).mockResolvedValue({ jobId: 2 })
    mock(api.getJob).mockResolvedValue(FAILED)
    const samePage = renderHook(() => useDirectoryScan('c1', 'b1', 'p/'))
    await waitFor(() => expect(samePage.result.current.result).not.toBeNull())
    await act(async () => samePage.result.current.start())
    await waitFor(() => expect(samePage.result.current.error).not.toBeNull())

    mock(api.latestScan).mockResolvedValueOnce(latestScanJobs({ latestDone: DONE, latestFailure: FAILED }))
    const reopened = renderHook(() => useDirectoryScan('c1', 'b1', 'p/'))
    await waitFor(() => expect(reopened.result.current.loaded).toBe(true))

    expect(shownState(reopened.result.current)).toEqual({ objectCount: 10, running: false, error: 'storage service error' })
    expect(shownState(reopened.result.current)).toEqual(shownState(samePage.result.current))
  })

  it('失敗のあとにまた成功していれば、新しい結果だけを持ち、失敗は出さない', async () => {
    mock(api.latestScan).mockResolvedValue(latestScanJobs({ latestDone: { ...DONE, id: 3, result: resultOf(30) } }))
    const { result } = renderHook(() => useDirectoryScan('c1', 'b1', 'p/'))
    await waitFor(() => expect(result.current.loaded).toBe(true))
    expect(shownState(result.current)).toEqual({ objectCount: 30, running: false, error: null })
  })

  // この画面で再走査を始めたときと同じく、走査中は前回の結果を残す (API は走査中に前の失敗を返さない)。
  it('開いた時点で再走査中なら、見張りに戻り、前回の結果を残す', async () => {
    mock(api.latestScan).mockResolvedValue(latestScanJobs({
      active: { id: 4, status: 'running', progress: { kind: 'count', done: 5 }, result: null },
      latestDone: DONE,
    }))
    mock(api.getJob).mockResolvedValue({ id: 4, status: 'running', progress: { kind: 'count', done: 7 }, result: null })
    const { result } = renderHook(() => useDirectoryScan('c1', 'b1', 'p/'))
    await waitFor(() => expect(result.current.scannedCount).toBe(7))
    expect(shownState(result.current)).toEqual({ objectCount: 10, running: true, error: null })
  })

  // 走査を始めた時点で前の失敗の文は消える。中止したあとに開き直しても、失敗を出し直さない (API も返さない)。
  it('再走査の失敗のあとにまた走査して中止したら、前回の結果だけを持ち、開き直しても同じになる', async () => {
    mock(api.latestScan).mockResolvedValueOnce(latestScanJobs({ latestDone: DONE, latestFailure: FAILED }))
    mock(api.startScan).mockResolvedValue({ jobId: 5 })
    mock(api.getJob).mockResolvedValue({ id: 5, status: 'canceled', progress: null, result: null })
    const samePage = renderHook(() => useDirectoryScan('c1', 'b1', 'p/'))
    await waitFor(() => expect(samePage.result.current.error).not.toBeNull())
    await act(async () => samePage.result.current.start())
    await waitFor(() => expect(samePage.result.current.canceled).toBe(true))

    mock(api.latestScan).mockResolvedValueOnce(latestScanJobs({ latestDone: DONE }))
    const reopened = renderHook(() => useDirectoryScan('c1', 'b1', 'p/'))
    await waitFor(() => expect(reopened.result.current.loaded).toBe(true))

    expect(shownState(reopened.result.current)).toEqual({ objectCount: 10, running: false, error: null })
    expect(shownState(reopened.result.current)).toEqual(shownState(samePage.result.current))
  })

  it('走査を始められなかったら、走査中を下ろして理由を持つ', async () => {
    mock(api.latestScan).mockResolvedValue(latestScanJobs({}))
    mock(api.startScan).mockRejectedValue(new Error('scan is disabled for this connection'))
    const { result } = renderHook(() => useDirectoryScan('c1', 'b1', 'p/'))
    await waitFor(() => expect(result.current.loaded).toBe(true))

    await act(async () => result.current.start())
    expect(result.current.running).toBe(false)
    expect(result.current.error).toBe('scan is disabled for this connection')
  })
})
