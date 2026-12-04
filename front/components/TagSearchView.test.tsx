import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { api } from '../lib/api/client'
import type { Tag } from '../lib/api/types'
import { TagSearchView } from './TagSearchView'
import { itemAt } from '../tests/itemAt'

afterEach(() => vi.restoreAllMocks())

const tags: Tag[] = [
  { id: 't1', name: '処理前', color: '#00ff00' },
  { id: 't2', name: '完了', color: '#0000ff' },
]

function renderView() {
  return render(
    <MemoryRouter>
      <TagSearchView connectionId="c1" />
    </MemoryRouter>,
  )
}

describe('TagSearchView', () => {
  it('全タグをチップとして出す', async () => {
    vi.spyOn(api, 'tags').mockResolvedValue(tags)
    vi.spyOn(api, 'tagSearch').mockResolvedValue([])
    renderView()

    expect(await screen.findByRole('button', { name: '処理前' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '完了' })).toBeInTheDocument()
  })

  it('選択が無いうちは検索せず、案内を出す', async () => {
    vi.spyOn(api, 'tags').mockResolvedValue(tags)
    const spy = vi.spyOn(api, 'tagSearch').mockResolvedValue([])
    renderView()

    expect(await screen.findByText(/タグを選ぶと/)).toBeInTheDocument()
    await waitFor(() => expect(spy).not.toHaveBeenCalled())
  })

  it('チップを選ぶと接続全体を検索してヒットを出す', async () => {
    const user = userEvent.setup()
    vi.spyOn(api, 'tags').mockResolvedValue(tags)
    vi.spyOn(api, 'tagSearch').mockResolvedValue([
      { tagId: 't1', bucket: 'bkt', kind: 'prefix', path: 'a/b/' },
      { tagId: 't1', bucket: 'bkt2', kind: 'bucket', path: '' },
    ])
    renderView()

    await user.click(await screen.findByRole('button', { name: '処理前' }))

    expect(await screen.findByText('2 件')).toBeInTheDocument()
    const list = screen.getByRole('table')
    expect(within(list).getByText('a/b/')).toBeInTheDocument()
    expect(within(list).getByText('(バケット直下)')).toBeInTheDocument()
    // 種別が分かるようにラベルを添える。
    expect(within(list).getByText('ディレクトリ')).toBeInTheDocument()
    expect(within(list).getByText('バケット')).toBeInTheDocument()
  })

  it('選んだタグが両方付いた場所は 1 行にまとめ、付いたタグを並べて件数は場所の数にする', async () => {
    const user = userEvent.setup()
    vi.spyOn(api, 'tags').mockResolvedValue(tags)
    vi.spyOn(api, 'tagSearch').mockResolvedValue([
      { tagId: 't1', bucket: 'bkt', kind: 'bucket', path: '' },
      { tagId: 't2', bucket: 'bkt', kind: 'bucket', path: '' },
      { tagId: 't1', bucket: 'bkt', kind: 'prefix', path: 'a/' },
      { tagId: 't2', bucket: 'bkt', kind: 'prefix', path: 'a/' },
      { tagId: 't2', bucket: 'bkt', kind: 'file', path: 'a' },
    ])
    renderView()

    await user.click(await screen.findByRole('button', { name: '処理前' }))
    await user.click(screen.getByRole('button', { name: '完了' }))

    expect(await screen.findByText('3 件')).toBeInTheDocument()
    const rows = within(screen.getByRole('table')).getAllByRole('row').slice(1)
    expect(rows).toHaveLength(3)
    expect(within(itemAt(rows, 0)).getByText('(バケット直下)')).toBeInTheDocument()
    expect(within(itemAt(rows, 0)).getByText('処理前')).toBeInTheDocument()
    expect(within(itemAt(rows, 0)).getByText('完了')).toBeInTheDocument()
    expect(within(itemAt(rows, 2)).queryByText('処理前')).not.toBeInTheDocument()
  })

  it('クリアで選択を解除する', async () => {
    const user = userEvent.setup()
    vi.spyOn(api, 'tags').mockResolvedValue(tags)
    vi.spyOn(api, 'tagSearch').mockResolvedValue([])
    renderView()

    await user.click(await screen.findByRole('button', { name: '処理前' }))
    await user.click(await screen.findByRole('button', { name: 'クリア' }))
    expect(await screen.findByText(/タグを選ぶと/)).toBeInTheDocument()
  })

  it('タグが 1 つも無ければ Settings へ誘導する', async () => {
    vi.spyOn(api, 'tags').mockResolvedValue([])
    vi.spyOn(api, 'tagSearch').mockResolvedValue([])
    renderView()

    expect(await screen.findByText(/タグがまだありません/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Settings' })).toHaveAttribute('href', '/settings/features')
  })
})

const LIST_CACHE = { fetchedAt: '2026-10-07T00:00:00.000Z', expiresAt: '2026-10-08T00:00:00.000Z', hit: false }

// 取り込む前の対象の確かめで読む一覧。existingKeys にあるキー (と、その上のディレクトリ) を「ある」とする。
function stubStorage(bucketNames: string[], existingKeys: string[]) {
  vi.spyOn(api, 'buckets').mockResolvedValue({
    buckets: bucketNames.map(name => ({ name, creationDate: null })),
    cache: LIST_CACHE,
  })
  return vi.spyOn(api, 'list').mockImplementation(async ({ bucket, prefix }) => {
    const keys = existingKeys
      .filter(uri => uri.startsWith(`s3://${bucket}/${prefix}`))
      .map(uri => uri.slice(`s3://${bucket}/`.length))
    return {
      directories: [],
      files: keys.map(key => ({ key, size: 1, lastModified: null })),
      nextCursor: null,
      cache: LIST_CACHE,
    }
  })
}

// 「どの場所にどのタグが付いているか」の持ち運び。
describe('TagSearchView タグ割り当ての入出力', () => {
  const pickFile = async (json: unknown, mode: '追記' | '置き換え' = '追記') => {
    const input = screen.getByLabelText('タグ割り当てをインポート') as HTMLInputElement
    const file = new File([JSON.stringify(json)], 'x.json', { type: 'application/json' })
    fireEvent.change(input, { target: { files: [file] } })
    // ファイルを選ぶと取り込み方法を聞かれる。既定は追記。
    fireEvent.click(await screen.findByRole('button', { name: mode }))
  }

  it('mado のファイルでなければ取り込まない', async () => {
    vi.spyOn(api, 'tags').mockResolvedValue(tags)
    vi.spyOn(api, 'tagSearch').mockResolvedValue([])
    renderView()
    await screen.findByLabelText('タグ割り当てをインポート')

    await pickFile({ hello: 'world' })
    expect(await screen.findByRole('alert')).toHaveTextContent('エクスポートファイルではありません')
  })

  it('既知のタグの割り当てを assignTag で入れ、既存はスキップする', async () => {
    vi.spyOn(api, 'tags').mockResolvedValue(tags)
    // 1 回目 = インポート前の既存確認。't1' が既に bkt/a/ に付いている。
    vi.spyOn(api, 'tagSearch').mockResolvedValue([
      { tagId: 't1', bucket: 'bkt', kind: 'prefix', path: 'a/' },
    ])
    const assign = vi.spyOn(api, 'assignTag').mockResolvedValue(undefined)
    stubStorage(['bkt', 'bkt2'], ['s3://bkt/b/c.txt'])
    renderView()
    await screen.findByLabelText('タグ割り当てをインポート')

    await pickFile({
      mado: 'tag-assignments', version: 1,
      tags: [{ name: '処理前', color: '#00ff00' }],
      assignments: [
        { tag: '処理前', target: 's3://bkt/a/' },        // 既存 → スキップ
        { tag: '処理前', target: 's3://bkt/b/c.txt' },   // 新規 (file)
        { tag: '処理前', target: 's3://bkt2/' },         // 新規 (bucket)
      ],
    })

    await waitFor(() => expect(assign).toHaveBeenCalledTimes(2))
    // パスから種別が決まる: 末尾スラッシュなし=file、空=bucket。
    expect(assign).toHaveBeenCalledWith({ connectionId: 'c1', bucket: 'bkt', kind: 'file', path: 'b/c.txt', tagId: 't1' })
    expect(assign).toHaveBeenCalledWith({ connectionId: 'c1', bucket: 'bkt2', kind: 'bucket', path: '', tagId: 't1' })
    expect(await screen.findByText('追加 2 件 / スキップ 1 件')).toBeInTheDocument()
  })

  // 取り込み先に無いタグは黙って作らず、作ってよいか聞く。
  it('未登録のタグは確認してから作成する', async () => {
    vi.spyOn(api, 'tags').mockResolvedValue(tags)
    vi.spyOn(api, 'tagSearch').mockResolvedValue([])
    const create = vi.spyOn(api, 'createTag').mockResolvedValue({ id: 't9', name: '新タグ', color: '#123456' })
    const assign = vi.spyOn(api, 'assignTag').mockResolvedValue(undefined)
    stubStorage(['bkt'], ['s3://bkt/x.txt'])
    renderView()
    await screen.findByLabelText('タグ割り当てをインポート')

    await pickFile({
      mado: 'tag-assignments', version: 1,
      tags: [{ name: '新タグ', color: '#123456' }],
      assignments: [{ tag: '新タグ', target: 's3://bkt/x.txt' }],
    })

    expect(await screen.findByText('未登録のタグがあります')).toBeInTheDocument()
    expect(create).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: '作成して取り込む' }))
    // 同梱された色でそのまま作り直す。
    await waitFor(() => expect(create).toHaveBeenCalledWith({ name: '新タグ', color: '#123456' }))
    await waitFor(() => expect(assign).toHaveBeenCalledWith({ connectionId: 'c1', bucket: 'bkt', kind: 'file', path: 'x.txt', tagId: 't9' }))
  })

  it('作成しないを選ぶとそのタグの割り当ては入らない', async () => {
    vi.spyOn(api, 'tags').mockResolvedValue(tags)
    vi.spyOn(api, 'tagSearch').mockResolvedValue([])
    const create = vi.spyOn(api, 'createTag')
    const assign = vi.spyOn(api, 'assignTag')
    renderView()
    await screen.findByLabelText('タグ割り当てをインポート')

    await pickFile({
      mado: 'tag-assignments', version: 1,
      tags: [{ name: '新タグ', color: '#123456' }],
      assignments: [{ tag: '新タグ', target: 's3://bkt/x.txt' }],
    })

    fireEvent.click(await screen.findByRole('button', { name: '作成しない' }))
    await waitFor(() => expect(screen.getByText(/失敗 1 件/)).toBeInTheDocument())
    expect(create).not.toHaveBeenCalled()
    expect(assign).not.toHaveBeenCalled()
  })

  it('s3:// で始まらない対象は、ディレクトリの書き誤りかもしれないので取り込まず失敗に数える', async () => {
    vi.spyOn(api, 'tags').mockResolvedValue(tags)
    vi.spyOn(api, 'tagSearch').mockResolvedValue([])
    const assign = vi.spyOn(api, 'assignTag')
    stubStorage(['training-data'], [])
    renderView()
    await screen.findByLabelText('タグ割り当てをインポート')

    await pickFile({
      mado: 'tag-assignments', version: 1, tags: [],
      assignments: [{ tag: '処理前', target: 'training-data/corpus-a' }],
    })

    expect(await screen.findByRole('alert')).toHaveTextContent('s3://バケット/パスの形でない対象は読めません: training-data/corpus-a')
    expect(assign).not.toHaveBeenCalled()
  })

  it('接続に無い対象は一覧で見せ、「取り込まない」なら入れずに失敗に数える', async () => {
    vi.spyOn(api, 'tags').mockResolvedValue(tags)
    vi.spyOn(api, 'tagSearch').mockResolvedValue([])
    const assign = vi.spyOn(api, 'assignTag').mockResolvedValue(undefined)
    stubStorage(['bkt'], ['s3://bkt/a/here.txt'])
    renderView()
    await screen.findByLabelText('タグ割り当てをインポート')

    await pickFile({
      mado: 'tag-assignments', version: 1, tags: [],
      assignments: [
        { tag: '処理前', target: 's3://bkt/a/here.txt' },
        { tag: '処理前', target: 's3://bkt/a/gone.txt' },
        { tag: '処理前', target: 's3://no-such-bucket/' },
      ],
    })

    const dialog = await screen.findByRole('dialog', { name: 'この接続に無い対象があります' })
    expect(within(dialog).getAllByRole('listitem').map(item => item.textContent))
      .toEqual(['s3://bkt/a/gone.txt', 's3://no-such-bucket/'])
    expect(assign).not.toHaveBeenCalled()
    fireEvent.click(within(dialog).getByRole('button', { name: '取り込まない' }))

    expect(await screen.findByText('追加 1 件 / スキップ 0 件 / 失敗 2 件')).toBeInTheDocument()
    expect(assign).toHaveBeenCalledTimes(1)
    expect(assign).toHaveBeenCalledWith({ connectionId: 'c1', bucket: 'bkt', kind: 'file', path: 'a/here.txt', tagId: 't1' })
  })

  it('接続に無い対象も「含めて取り込む」を選べば入れる', async () => {
    vi.spyOn(api, 'tags').mockResolvedValue(tags)
    vi.spyOn(api, 'tagSearch').mockResolvedValue([])
    const assign = vi.spyOn(api, 'assignTag').mockResolvedValue(undefined)
    stubStorage(['bkt'], [])
    renderView()
    await screen.findByLabelText('タグ割り当てをインポート')

    await pickFile({
      mado: 'tag-assignments', version: 1, tags: [],
      assignments: [{ tag: '処理前', target: 's3://bkt/later/' }],
    })

    fireEvent.click(await screen.findByRole('button', { name: '含めて取り込む' }))
    await waitFor(() => expect(assign).toHaveBeenCalledWith({ connectionId: 'c1', bucket: 'bkt', kind: 'prefix', path: 'later/', tagId: 't1' }))
  })

  it('対象を確かめている間は、何件目かを出す', async () => {
    vi.spyOn(api, 'tags').mockResolvedValue(tags)
    vi.spyOn(api, 'tagSearch').mockResolvedValue([])
    stubStorage(['bkt'], [])
    vi.spyOn(api, 'list').mockReturnValue(new Promise(() => {}))
    renderView()
    await screen.findByLabelText('タグ割り当てをインポート')

    await pickFile({
      mado: 'tag-assignments', version: 1, tags: [],
      assignments: [{ tag: '処理前', target: 's3://bkt/a/' }, { tag: '処理前', target: 's3://bkt/b/' }],
    })

    expect(await screen.findByRole('status')).toHaveTextContent('対象を確認中 0 / 2')
  })
})
