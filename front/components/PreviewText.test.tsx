import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '@mado/design-system/http'
import { PreviewText } from './PreviewText'

vi.mock('../lib/api/client', () => ({
  api: {
    textPreviewUrl: vi.fn(() => 'http://x/text'),
    readHead: vi.fn(async () => previewHeadOf(new Uint8Array(0))),
  },
}))
vi.mock('@mado/design-system/clipboard', () => ({
  copyText: vi.fn(async () => true),
}))

import { api } from '../lib/api/client'
import { copyText } from '@mado/design-system/clipboard'
import { previewHeadOf } from '../tests/previewHead'
import type { PreviewHead } from '../lib/api/preview-client'


afterEach(() => {
  vi.clearAllMocks()
})

describe('PreviewText - copy', () => {
  it('読み込んだテキストをコピーできる', async () => {
    vi.mocked(api.readHead).mockResolvedValue(previewHeadOf('hello\nworld'))
    render(<PreviewText connectionId="c" bucket="b" k="x.txt" />)
    const button = await screen.findByRole('button', { name: '内容をコピー' })
    await userEvent.click(button)
    expect(copyText).toHaveBeenCalledWith('hello\nworld')
  })

  it('読み込み中はコピーボタンを出さない', () => {
    vi.mocked(api.readHead).mockReturnValue(new Promise<PreviewHead>(() => {}))
    render(<PreviewText connectionId="c" bucket="b" k="x.txt" />)
    expect(screen.queryByRole('button', { name: '内容をコピー' })).toBeNull()
    expect(screen.getByText('読み込み中…')).toBeInTheDocument()
  })
})

describe('PreviewText - スニッフ', () => {
  it('拡張子が unknown でも中身がテキストなら開ける', async () => {
    vi.mocked(api.readHead).mockResolvedValue(previewHeadOf('#!/bin/sh\necho hi'))
    const { container } = render(<PreviewText connectionId="c" bucket="b" k="run.sh" />)
    await screen.findByRole('button', { name: '内容をコピー' })
    expect(container.querySelector('pre.code-view')?.textContent).toBe('#!/bin/sh\necho hi')
  })

  it('NUL を含むファイルは「プレビュー非対応」', async () => {
    vi.mocked(api.readHead).mockResolvedValue(previewHeadOf(new Uint8Array([0x93, 0x4e, 0x00])))
    render(<PreviewText connectionId="c" bucket="b" k="a.npy" />)
    expect(await screen.findByText(/プレビュー非対応/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '内容をコピー' })).toBeNull()
  })

  it('取得に失敗したらエラーを出す', async () => {
    vi.mocked(api.readHead).mockRejectedValue(new Error('Not Found'))
    render(<PreviewText connectionId="c" bucket="b" k="x.txt" />)
    expect(await screen.findByText('Not Found')).toBeInTheDocument()
  })
})

describe('PreviewText - 先頭だけを読んだとき', () => {
  it('API が先頭だけを返したと知らせたら、全体の大きさと一緒に先頭だけであることを書く', async () => {
    vi.mocked(api.readHead).mockResolvedValue(previewHeadOf('line 1\n', { truncated: true, totalBytes: 200 * 1024 }))
    render(<PreviewText connectionId="c" bucket="b" k="big.txt" />)
    expect(await screen.findByText(/^先頭.+までを表示しています（全体200\.0 KiB）。$/)).toBeInTheDocument()
  })

  it('続きが無ければ、先頭だけとは書かない', async () => {
    vi.mocked(api.readHead).mockResolvedValue(previewHeadOf('line 1\n', { totalBytes: 7 }))
    render(<PreviewText connectionId="c" bucket="b" k="small.txt" />)
    await screen.findByRole('button', { name: '内容をコピー' })
    expect(screen.queryByText(/までを表示しています/)).toBeNull()
  })
})

describe('PreviewText - 表示形式', () => {
  afterEach(() => {
    localStorage.clear()
  })

  it('形式を推測して色を付け、選択欄の「自動」に推測した形式を出す', async () => {
    vi.mocked(api.readHead).mockResolvedValue(previewHeadOf('model:\n  layers: 12\n'))
    const { container } = render(<PreviewText connectionId="c" bucket="b" k="configs/train.yaml" />)
    expect(await screen.findByLabelText('表示形式')).toHaveValue('auto')
    expect(screen.getByRole('option', { name: '自動（YAML）' })).toBeInTheDocument()
    expect(container.querySelector('pre.code-view .hljs-attr')?.textContent).toBe('model:')
  })

  it('選び直した形式で表示し、同じ拡張子の次のファイルにも使う。「自動」に戻すと忘れる', async () => {
    vi.mocked(api.readHead).mockResolvedValue(previewHeadOf('2026-10-10 12:00:00 ERROR failed\n'))
    const { container, unmount } = render(<PreviewText connectionId="c" bucket="b" k="logs/a.out" />)
    const select = await screen.findByLabelText('表示形式')
    expect(screen.getByRole('option', { name: '自動（ログ）' })).toBeInTheDocument()
    expect(container.querySelector('.code-log-error')).not.toBeNull()

    await userEvent.selectOptions(select, 'plaintext')
    expect(container.querySelector('.code-log-error')).toBeNull()
    expect(JSON.parse(localStorage.getItem('mado.codeLanguage')!)).toEqual({ out: 'plaintext' })
    unmount()

    render(<PreviewText connectionId="c" bucket="b" k="logs/b.out" />)
    const next = await screen.findByLabelText('表示形式')
    expect(next).toHaveValue('plaintext')
    await userEvent.selectOptions(next, 'auto')
    expect(JSON.parse(localStorage.getItem('mado.codeLanguage')!)).toEqual({})
  })
})

describe('PreviewText - 対象が無いとき', () => {
  it('対象が無い (404) と分かったら知らせる', async () => {
    vi.mocked(api.readHead).mockRejectedValue(new ApiError({ status: 404, code: 'not_found', message: 'object not found: x.txt' }))
    const onMissing = vi.fn()
    render(<PreviewText connectionId="c" bucket="b" k="x.txt" onMissing={onMissing} />)
    expect(await screen.findByText('object not found: x.txt')).toBeInTheDocument()
    expect(onMissing).toHaveBeenCalledTimes(1)
  })

  it('ほかの失敗では知らせない', async () => {
    vi.mocked(api.readHead).mockRejectedValue(new ApiError({ status: 502, code: 'storage_unavailable', message: 'storage service error' }))
    const onMissing = vi.fn()
    render(<PreviewText connectionId="c" bucket="b" k="x.txt" onMissing={onMissing} />)
    expect(await screen.findByText('storage service error')).toBeInTheDocument()
    expect(onMissing).not.toHaveBeenCalled()
  })
})
