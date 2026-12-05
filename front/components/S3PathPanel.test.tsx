import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { S3PathPanel } from './S3PathPanel'

vi.mock('../lib/api/client', () => ({
  api: { list: vi.fn() },
}))

import { api } from '../lib/api/client'

afterEach(() => {
  ;(api.list as ReturnType<typeof vi.fn>).mockReset()
  vi.clearAllMocks()
})

function renderPanel() {
  return render(
    <MemoryRouter>
      <S3PathPanel connectionId="c1" />
    </MemoryRouter>,
  )
}

// 「開く」・Enter で移った先を確かめるため、今の場所を画面に出す。
function CurrentLocation() {
  const location = useLocation()
  return <output aria-label="current location">{location.pathname + location.search}</output>
}

function renderPanelWithLocation() {
  return render(
    <MemoryRouter initialEntries={['/storage/c1/']}>
      <Routes>
        <Route path="*" element={<><S3PathPanel connectionId="c1" /><CurrentLocation /></>} />
      </Routes>
    </MemoryRouter>,
  )
}

const currentLocation = () => screen.getByRole('status', { name: 'current location' }).textContent

function deferred<Value>() {
  let resolve!: (value: Value) => void
  const promise = new Promise<Value>(accept => { resolve = accept })
  return { promise, resolve }
}

describe('S3PathPanel', () => {
  // 決まりを placeholder に書くと、打ち始めたとたんに消え、狭い画面では途中で切れる。
  it('前方一致とフルキーの決まりを、placeholder でなく欄の下に書く', () => {
    renderPanel()
    const input = screen.getByLabelText('S3 パスで移動')
    expect(input).toHaveAttribute('placeholder', 's3://bucket/keyを貼り付け')
    expect(input).toHaveAccessibleDescription('パスの先頭が一致するものを出します（前方一致）。キーを最後まで入れると、そのファイルだけを出します。')
  })

  it('s3:// パスを解釈して bucket と prefix で api.list を呼ぶ', async () => {
    ;(api.list as ReturnType<typeof vi.fn>).mockResolvedValue({
      directories: ['debug/x/sub/'],
      files: [],
      nextCursor: null,
    })

    const user = userEvent.setup()
    renderPanel()
    await user.type(screen.getByLabelText('S3 パスで移動'), 's3://example-bucket/debug/x/')

    await waitFor(() =>
      expect(api.list).toHaveBeenCalledWith({ connectionId: 'c1', bucket: 'example-bucket', prefix: 'debug/x/', recursive: false }),
    )
  })

  it('treats an incomplete (no trailing slash) prefix as a prefix match — s3cmd ls 相当', async () => {
    const listMock = api.list as ReturnType<typeof vi.fn>
    // 不完全 prefix で前方一致したディレクトリが返る
    listMock.mockResolvedValue({
      directories: [
        'debug/dialogue-restore-asr-v1/partition-test-1gpu-3h/',
        'debug/dialogue-restore-asr-v1/partition-test-2gpu-6h/',
      ],
      files: [],
      nextCursor: null,
    })

    const user = userEvent.setup()
    renderPanel()
    await user.type(
      screen.getByLabelText('S3 パスで移動'),
      's3://example-bucket/debug/dialogue-restore-asr-v1/partition-test-1gp',
    )

    await waitFor(() =>
      expect(listMock).toHaveBeenCalledWith({
        connectionId: 'c1', bucket: 'example-bucket', prefix: 'debug/dialogue-restore-asr-v1/partition-test-1gp',
        recursive: false,
      }),
    )
    // 前方一致したディレクトリが「入力 prefix の最後の / 以降」の相対名で出る
    expect(await screen.findByText(/partition-test-1gpu-3h\//)).toBeInTheDocument()
    expect(screen.getByText(/partition-test-2gpu-6h\//)).toBeInTheDocument()
  })

  it('ディレクトリ行は StorageBucket ページへのリンクになる', async () => {
    ;(api.list as ReturnType<typeof vi.fn>).mockResolvedValue({
      directories: ['debug/x/sub/'],
      files: [],
      nextCursor: null,
    })

    const user = userEvent.setup()
    renderPanel()
    await user.type(screen.getByLabelText('S3 パスで移動'), 's3://example-bucket/debug/x/')

    const link = await screen.findByRole('link', { name: /sub\// })
    expect(link.getAttribute('href')).toBe('/storage/c1/example-bucket/debug/x/sub/')
  })

  it('ファイル行は親ディレクトリ + ?preview= へのリンクになる', async () => {
    ;(api.list as ReturnType<typeof vi.fn>).mockResolvedValue({
      directories: [],
      files: [{ key: 'debug/x/result.tar.xz', size: 1, lastModified: null }],
      nextCursor: null,
    })

    const user = userEvent.setup()
    renderPanel()
    await user.type(screen.getByLabelText('S3 パスで移動'), 's3://example-bucket/debug/x/')

    const link = await screen.findByRole('link', { name: /result\.tar\.xz/ })
    expect(link.getAttribute('href')).toBe(
      '/storage/c1/example-bucket/debug/x/?preview=debug%2Fx%2Fresult.tar.xz',
    )
  })

  it('shows an "→ 開く" link for a trailing-slash path (実在ディレクトリ指定)', async () => {
    ;(api.list as ReturnType<typeof vi.fn>).mockResolvedValue({
      directories: [],
      files: [],
      nextCursor: null,
    })

    const user = userEvent.setup()
    renderPanel()
    await user.type(screen.getByLabelText('S3 パスで移動'), 's3://example-bucket/debug/x/')

    const openLink = await screen.findByRole('link', { name: /を開く/ })
    expect(openLink.getAttribute('href')).toBe('/storage/c1/example-bucket/debug/x/')
  })

  it('does NOT show the "開く" link for an incomplete prefix (末尾スラッシュなし)', async () => {
    ;(api.list as ReturnType<typeof vi.fn>).mockResolvedValue({
      directories: ['debug/x/partition-1/'],
      files: [],
      nextCursor: null,
    })

    const user = userEvent.setup()
    renderPanel()
    await user.type(screen.getByLabelText('S3 パスで移動'), 's3://example-bucket/debug/x/partition')

    await screen.findByText(/partition-1\//)
    expect(screen.queryByRole('link', { name: /を開く/ })).toBeNull()
  })

  it('応答が打ち切られていれば「多すぎる」ことを示す', async () => {
    ;(api.list as ReturnType<typeof vi.fn>).mockResolvedValue({
      directories: ['debug/a/'],
      files: [],
      nextCursor: 'tok',
    })

    const user = userEvent.setup()
    renderPanel()
    await user.type(screen.getByLabelText('S3 パスで移動'), 's3://example-bucket/debug/')

    expect(
      await screen.findByText(/結果が多すぎます/),
    ).toBeInTheDocument()
  })

  it('shows "一致するパスがありません" when the listing is empty', async () => {
    ;(api.list as ReturnType<typeof vi.fn>).mockResolvedValue({
      directories: [],
      files: [],
      nextCursor: null,
    })

    const user = userEvent.setup()
    renderPanel()
    await user.type(screen.getByLabelText('S3 パスで移動'), 's3://example-bucket/nonexistent')

    expect(await screen.findByText('一致するパスがありません。')).toBeInTheDocument()
  })

  it('解釈できない (空の) 入力では api.list を呼ばない', async () => {
    const user = userEvent.setup()
    renderPanel()
    const input = screen.getByLabelText('S3 パスで移動')
    await user.type(input, 's3://')
    // 少し待っても api.list は呼ばれない
    await new Promise(r => setTimeout(r, 400))
    expect(api.list).not.toHaveBeenCalled()
  })

  it('この画面の Web URL を貼ると、一覧を取らずに「開く」を出し、Enter でそのページへ移る', async () => {
    const user = userEvent.setup()
    renderPanelWithLocation()
    const input = screen.getByLabelText('S3 パスで移動')
    await user.click(input)
    await user.paste(`${window.location.origin}/storage/c2/example-bucket/debug/?preview=debug%2Fa.wav`)

    expect(screen.getByRole('link', { name: /を開く/ }).getAttribute('href'))
      .toBe('/storage/c2/example-bucket/debug/?preview=debug%2Fa.wav')
    await user.keyboard('{Enter}')

    expect(currentLocation()).toBe('/storage/c2/example-bucket/debug/?preview=debug%2Fa.wav')
    await new Promise(r => setTimeout(r, 400))
    expect(api.list).not.toHaveBeenCalled()
  })

  it('ほかのサイトの URL は一覧を取らず、入力の形を案内する', async () => {
    const user = userEvent.setup()
    renderPanel()
    await user.click(screen.getByLabelText('S3 パスで移動'))
    await user.paste('https://other.example.com/storage/c1/example-bucket/')

    expect(await screen.findByText('s3://bucket/keyの形か、この画面のWeb URLを入力してください。')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /を開く/ })).toBeNull()
    expect(api.list).not.toHaveBeenCalled()
  })

  it('一覧の取得に失敗したときは「開く」を出さず、Enter でも移らない', async () => {
    ;(api.list as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('storage object not found'))
    const user = userEvent.setup()
    renderPanelWithLocation()
    await user.type(screen.getByLabelText('S3 パスで移動'), 's3://no-such-bucket/data/')

    expect(await screen.findByText('storage object not found')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /を開く/ })).toBeNull()
    await user.keyboard('{Enter}')
    expect(currentLocation()).toBe('/storage/c1/')
  })

  it('末尾に / が無くても、同じ名前のディレクトリが結果にあれば Enter でそこへ移る', async () => {
    ;(api.list as ReturnType<typeof vi.fn>).mockResolvedValue({
      directories: ['debug/samples/', 'debug/samples-old/'],
      files: [],
      nextCursor: null,
    })
    const user = userEvent.setup()
    renderPanelWithLocation()
    await user.type(screen.getByLabelText('S3 パスで移動'), 's3://example-bucket/debug/samples')

    expect(await screen.findByRole('link', { name: 'example-bucket/debug/samples/ を開く' })).toBeInTheDocument()
    await user.keyboard('{Enter}')
    expect(currentLocation()).toBe('/storage/c1/example-bucket/debug/samples/')
  })

  it('貼ってすぐ Enter を押したときは、一覧が届いてから同じ名前のディレクトリへ移る', async () => {
    const listed = deferred<{ directories: string[]; files: never[]; nextCursor: null }>()
    ;(api.list as ReturnType<typeof vi.fn>).mockReturnValue(listed.promise)
    const user = userEvent.setup()
    renderPanelWithLocation()
    await user.click(screen.getByLabelText('S3 パスで移動'))
    await user.paste('s3://example-bucket/debug/samples')
    await user.keyboard('{Enter}')
    expect(currentLocation()).toBe('/storage/c1/')

    await waitFor(() => expect(api.list).toHaveBeenCalled())
    listed.resolve({ directories: ['debug/samples/'], files: [], nextCursor: null })

    await waitFor(() => expect(currentLocation()).toBe('/storage/c1/example-bucket/debug/samples/'))
  })

  it('「結果が多すぎます」は結果の一覧より前に出す', async () => {
    ;(api.list as ReturnType<typeof vi.fn>).mockResolvedValue({
      directories: ['debug/a/', 'debug/b/'],
      files: [],
      nextCursor: 'tok',
    })
    const user = userEvent.setup()
    renderPanel()
    await user.type(screen.getByLabelText('S3 パスで移動'), 's3://example-bucket/debug/')

    const note = await screen.findByText(/結果が多すぎます/)
    const results = screen.getByRole('list')
    expect(note.compareDocumentPosition(results) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })
})
