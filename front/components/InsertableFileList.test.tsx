import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { InsertableFileList } from './InsertableFileList'

vi.mock('../lib/api/client', () => ({
  api: { list: vi.fn() },
}))

import { api } from '../lib/api/client'

afterEach(() => {
  ;(api.list as ReturnType<typeof vi.fn>).mockReset()
  vi.clearAllMocks()
})

describe('InsertableFileList', () => {
  it('recursive:false で取得し、現在の prefix 配下のファイルとディレクトリを描く', async () => {
    ;(api.list as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      directories: ['docs/images/', 'docs/data/'],
      files: [
        { key: 'docs/spec.md',   size: 100, lastModified: null },
        { key: 'docs/notes.txt', size:  50, lastModified: null },
      ],
      nextCursor: null,
    })

    render(
      <InsertableFileList
        connectionId="c1"
        bucket="b1"
        prefix="docs/"
        onInsert={() => {}}
      />,
    )

    await screen.findByText(/spec\.md/)
    expect(api.list).toHaveBeenCalledWith({ connectionId: 'c1', bucket: 'b1', prefix: 'docs/', recursive: false })
    // basename だけが表示される (prefix の 'docs/' は剥がれる)
    expect(screen.getByText(/images\//)).toBeInTheDocument()
    expect(screen.getByText(/data\//)).toBeInTheDocument()
    expect(screen.getByText(/notes\.txt/)).toBeInTheDocument()
  })

  it('ディレクトリ行を押すと { name, isDir:true, fullKey } で onInsert を呼ぶ', async () => {
    ;(api.list as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      directories: ['docs/images/'],
      files: [],
      nextCursor: null,
    })

    const onInsert = vi.fn()
    const user = userEvent.setup()
    render(
      <InsertableFileList
        connectionId="c1"
        bucket="b1"
        prefix="docs/"
        onInsert={onInsert}
      />,
    )

    // ディレクトリ行の name ボタン (title="クリックして本文に挿入") をクリック
    const dirRowName = await screen.findByRole('button', { name: /images\// })
    await user.click(dirRowName)

    expect(onInsert).toHaveBeenCalledTimes(1)
    expect(onInsert).toHaveBeenCalledWith({
      name: 'images',
      isDir: true,
      fullKey: 'docs/images/',
    })
  })

  it('ファイル行なら isDir:false で onInsert を呼ぶ', async () => {
    ;(api.list as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      directories: [],
      files: [{ key: 'docs/spec.md', size: 100, lastModified: null }],
      nextCursor: null,
    })

    const onInsert = vi.fn()
    const user = userEvent.setup()
    render(
      <InsertableFileList
        connectionId="c1"
        bucket="b1"
        prefix="docs/"
        onInsert={onInsert}
      />,
    )

    await user.click(await screen.findByRole('button', { name: /spec\.md/ }))
    expect(onInsert).toHaveBeenCalledWith({
      name: 'spec.md',
      isDir: false,
      fullKey: 'docs/spec.md',
    })
  })

  it('ディレクトリの「開く」を押すと、その中を新しい prefix で取り直す', async () => {
    const listMock = api.list as ReturnType<typeof vi.fn>
    listMock.mockResolvedValueOnce({
      directories: ['docs/sub/'],
      files: [],
      nextCursor: null,
    })
    listMock.mockResolvedValueOnce({
      directories: [],
      files: [{ key: 'docs/sub/inside.md', size: 10, lastModified: null }],
      nextCursor: null,
    })

    const onInsert = vi.fn()
    const user = userEvent.setup()
    render(
      <InsertableFileList
        connectionId="c1"
        bucket="b1"
        prefix="docs/"
        onInsert={onInsert}
      />,
    )

    await screen.findByRole('button', { name: /sub\// })
    // 「開く」を押す → prefix='docs/sub/' で再 fetch
    await user.click(screen.getByRole('button', { name: 'sub を開く' }))
    await waitFor(() => expect(listMock).toHaveBeenCalledTimes(2))
    expect(listMock.mock.calls[1]).toEqual([{ connectionId: 'c1', bucket: 'b1', prefix: 'docs/sub/', recursive: false }])

    // 中身が新しいリストに置き換わる
    await screen.findByText(/inside\.md/)
    // 「開く」は副作用として prefix を変えるだけ — onInsert は発火していない
    expect(onInsert).not.toHaveBeenCalled()
  })

  it('パンくずを描き、上の階層を押すとそこへ移動する', async () => {
    const listMock = api.list as ReturnType<typeof vi.fn>
    // 1 回目: prefix='docs/sub/'
    listMock.mockResolvedValueOnce({
      directories: [],
      files: [{ key: 'docs/sub/inside.md', size: 1, lastModified: null }],
      nextCursor: null,
    })
    // 2 回目: prefix='docs/' (パン屑から戻る)
    listMock.mockResolvedValueOnce({
      directories: ['docs/sub/'],
      files: [],
      nextCursor: null,
    })

    const user = userEvent.setup()
    render(
      <InsertableFileList
        connectionId="c1"
        bucket="b1"
        prefix="docs/sub/"
        onInsert={() => {}}
      />,
    )
    await screen.findByText(/inside\.md/)

    // パン屑: bucket / docs / sub
    // 'docs' を押すと prefix='docs/' に戻る
    await user.click(screen.getByRole('button', { name: 'docs' }))
    await waitFor(() => expect(listMock).toHaveBeenCalledTimes(2))
    expect(listMock.mock.calls[1]).toEqual([{ connectionId: 'c1', bucket: 'b1', prefix: 'docs/', recursive: false }])
  })

  it('パンくずの先頭 (バケット名) を押すと prefix が空になる', async () => {
    const listMock = api.list as ReturnType<typeof vi.fn>
    listMock.mockResolvedValueOnce({
      directories: [],
      files: [{ key: 'docs/sub/x.md', size: 1, lastModified: null }],
      nextCursor: null,
    })
    listMock.mockResolvedValueOnce({
      directories: ['docs/'],
      files: [],
      nextCursor: null,
    })

    const user = userEvent.setup()
    render(
      <InsertableFileList
        connectionId="c1"
        bucket="b1"
        prefix="docs/sub/"
        onInsert={() => {}}
      />,
    )
    await screen.findByText(/x\.md/)

    // bucket 名 (== prefix='' へのリンク) を押す
    await user.click(screen.getByRole('button', { name: 'b1' }))
    await waitFor(() => expect(listMock).toHaveBeenCalledTimes(2))
    expect(listMock.mock.calls[1]).toEqual([{ connectionId: 'c1', bucket: 'b1', prefix: '', recursive: false }])
  })

  it('prefix にエントリが無ければその旨を出す', async () => {
    ;(api.list as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      directories: [],
      files: [],
      nextCursor: null,
    })

    render(
      <InsertableFileList
        connectionId="c1"
        bucket="b1"
        prefix="empty/"
        onInsert={() => {}}
      />,
    )
    expect(await screen.findByText('エントリなし')).toBeInTheDocument()
  })

  it('行を押すとリンクが入ることを、一覧の上に書いておく', async () => {
    ;(api.list as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ directories: [], files: [], nextCursor: null })
    render(<InsertableFileList connectionId="c1" bucket="b1" prefix="docs/" onInsert={() => {}} />)
    expect(await screen.findByText('クリックで本文にリンクを挿入')).toBeInTheDocument()
  })

  it('続きがあれば「さらに読み込む」で次のページを後ろに足す', async () => {
    const listMock = api.list as ReturnType<typeof vi.fn>
    listMock.mockResolvedValueOnce({
      directories: [],
      files: [{ key: 'docs/a.md', size: 1, lastModified: null }],
      nextCursor: 'tok',
    })
    listMock.mockResolvedValueOnce({
      directories: [],
      files: [{ key: 'docs/b.md', size: 1, lastModified: null }],
      nextCursor: null,
    })
    const user = userEvent.setup()
    render(<InsertableFileList connectionId="c1" bucket="b1" prefix="docs/" onInsert={() => {}} />)
    await screen.findByText(/a\.md/)

    await user.click(screen.getByRole('button', { name: 'さらに読み込む' }))
    await screen.findByText(/b\.md/)
    expect(listMock.mock.calls[1]).toEqual([{ connectionId: 'c1', bucket: 'b1', prefix: 'docs/', cursor: 'tok', recursive: false }])
    // 前のページの行も残す。続きが無くなればボタンを消す。
    expect(screen.getByText(/a\.md/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'さらに読み込む' })).not.toBeInTheDocument()
  })

  it('名前で絞り込むと、ディレクトリに前方一致の文字を足して取り直す', async () => {
    const listMock = api.list as ReturnType<typeof vi.fn>
    listMock.mockResolvedValueOnce({
      directories: [],
      files: [{ key: 'docs/a.md', size: 1, lastModified: null }],
      nextCursor: null,
    })
    listMock.mockResolvedValueOnce({
      directories: [],
      files: [{ key: 'docs/utt-00150.json', size: 1, lastModified: null }],
      nextCursor: null,
    })
    const user = userEvent.setup()
    render(<InsertableFileList connectionId="c1" bucket="b1" prefix="docs/" onInsert={() => {}} />)
    await screen.findByText(/a\.md/)

    await user.type(screen.getByRole('searchbox', { name: '名前で絞り込む (前方一致)' }), 'utt-0015')
    // 表示する名前はディレクトリからの相対のまま。
    expect(await screen.findByText('utt-00150.json')).toBeInTheDocument()
    expect(listMock).toHaveBeenLastCalledWith({ connectionId: 'c1', bucket: 'b1', prefix: 'docs/utt-0015', recursive: false })
  })
})
