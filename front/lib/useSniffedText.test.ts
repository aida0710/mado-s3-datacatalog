import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '@mado/design-system/http'
import { useSniffedText } from './useSniffedText'
import { TEXT_HEAD_BYTES } from './textSniff'
import { setLocale } from '../i18n/locale'

vi.mock('./api/client', () => ({
  api: { readHead: vi.fn() },
}))

import { api } from './api/client'

afterEach(() => {
  vi.clearAllMocks()
  setLocale('ja')
})

const utf8 = (s: string): Uint8Array => new TextEncoder().encode(s)

describe('useSniffedText', () => {
  it('最初は loading', () => {
    vi.mocked(api.readHead).mockReturnValue(new Promise<Uint8Array>(() => {}))
    const { result } = renderHook(() => useSniffedText('/x'))
    expect(result.current.status).toBe('loading')
  })

  it('NUL を含まなければ text (不可逆 UTF-8 デコード)', async () => {
    vi.mocked(api.readHead).mockResolvedValue(utf8('こんにちは\n世界'))
    const { result } = renderHook(() => useSniffedText('/x'))
    await waitFor(() => expect(result.current.status).toBe('text'))
    expect(result.current).toEqual({ status: 'text', text: 'こんにちは\n世界', truncated: false })
  })

  it('先頭 TEXT_HEAD_BYTES ちょうど返ってきたら、続きがあるものとして truncated にする', async () => {
    vi.mocked(api.readHead).mockResolvedValue(new Uint8Array(TEXT_HEAD_BYTES).fill(0x61))
    const { result } = renderHook(() => useSniffedText('/x'))
    await waitFor(() => expect(result.current.status).toBe('text'))
    expect(result.current).toMatchObject({ status: 'text', truncated: true })
  })

  it('NUL を含めば binary', async () => {
    vi.mocked(api.readHead).mockResolvedValue(new Uint8Array([0x93, 0x4e, 0x00]))
    const { result } = renderHook(() => useSniffedText('/x'))
    await waitFor(() => expect(result.current.status).toBe('binary'))
  })

  it('取得に失敗したら error', async () => {
    vi.mocked(api.readHead).mockRejectedValue(new Error('Not Found'))
    const { result } = renderHook(() => useSniffedText('/x'))
    await waitFor(() => expect(result.current.status).toBe('error'))
    expect(result.current).toEqual({ status: 'error', message: 'Not Found', notFound: false })
  })

  it('API が 404 を返したら notFound にして、API の文をそのまま出す', async () => {
    vi.mocked(api.readHead).mockRejectedValue(new ApiError({
      status: 404,
      code: 'not_found',
      message: 'object not found: s3://example-bucket/missing.txt',
    }))
    const { result } = renderHook(() => useSniffedText('/x'))
    await waitFor(() => expect(result.current.status).toBe('error'))
    expect(result.current).toEqual({
      status: 'error',
      message: 'object not found: s3://example-bucket/missing.txt',
      notFound: true,
    })
  })

  it('言語を切り替えると、画面側で起きた失敗の文を再取得せずに翻訳する', async () => {
    setLocale('ja')
    vi.mocked(api.readHead).mockRejectedValue(new Error('サーバーに接続できませんでした。'))
    const { result } = renderHook(() => useSniffedText('/x'))
    await waitFor(() => expect(result.current.status).toBe('error'))
    act(() => setLocale('en'))
    expect(result.current).toEqual({ status: 'error', message: 'Could not reach the server.', notFound: false })
    expect(api.readHead).toHaveBeenCalledTimes(1)
  })

  it('先頭 TEXT_HEAD_BYTES だけ要求する', async () => {
    vi.mocked(api.readHead).mockResolvedValue(utf8('hi'))
    renderHook(() => useSniffedText('/some/url'))
    await waitFor(() => expect(api.readHead).toHaveBeenCalledWith('/some/url', 65536))
  })

  it('url が変わったら再マウントなしでも loading に戻る', async () => {
    vi.mocked(api.readHead).mockResolvedValue(utf8('first'))
    const { result, rerender } = renderHook(({ url }) => useSniffedText(url), {
      initialProps: { url: '/a' },
    })
    await waitFor(() => expect(result.current).toEqual({ status: 'text', text: 'first', truncated: false }))

    vi.mocked(api.readHead).mockReturnValue(new Promise<Uint8Array>(() => {}))
    rerender({ url: '/b' })
    expect(result.current.status).toBe('loading')
  })
})
