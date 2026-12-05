import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '@mado/design-system/http'
import { StorageBrowser } from './StorageBrowser'

vi.mock('../lib/api/client', () => ({
  api: {
    list: vi.fn(),
    invalidateList: vi.fn(),
    downloadUrl: vi.fn(() => 'http://x/dl'),
    // タグ機能 (StorageBrowser のバッチ取得 effect) が既定で叩く分。
    // このテストファイルはタグの挙動自体は検証しないので、空を返すだけにしておく。
    tags: vi.fn(() => Promise.resolve([])),
    tagAssignments: vi.fn(() => Promise.resolve({})),
    // タグの全体トグル (useTagsEnabled) が読む設定。既定 (未設定 = 有効) を返す。
    settings: vi.fn(() => Promise.resolve({})),
    // 接続ごとの権限 (useCapabilities)。ここでは全許可の 1 件を返す。
    listConnections: vi.fn(() => Promise.resolve([])),
    // CacheBanner は fetchedAt が null なら時刻を出さないので、テストでは固定で null を返す。
    lastFetched: { list: vi.fn(() => null) },
    // 配下の集計の要約 (CacheBanner の trailing)。未走査を既定にする。
    latestScan: vi.fn(() => Promise.resolve({ active: null, latestDone: null, latestFailure: null })),
  },
}))

import { api } from '../lib/api/client'
import { itemAt } from '../tests/itemAt'

afterEach(() => {
  // mockResolvedValueOnce のキューを完全に空にするため reset (clear だけだと残る)。
  // 残ったキューが次のテストで誤消費されると、見かけ上関係ないテストが落ちる。
  ;(api.list as ReturnType<typeof vi.fn>).mockReset()
  ;(api.lastFetched.list as ReturnType<typeof vi.fn>).mockReset().mockReturnValue(null)
  vi.clearAllMocks()
})

/** 表の下のページャ。表の上 (取得時刻の帯) にも同じ名前の前へ・次へがあるので、下のほうに絞って押す。 */
function bottomPager() {
  return within(screen.getByRole('navigation', { name: 'ページ送り' }))
}

function renderBrowser(prefix = 'voice/') {
  return render(
    <MemoryRouter>
      <StorageBrowser connectionId="c1" bucket="b1" prefix={prefix} />
    </MemoryRouter>,
  )
}

describe('StorageBrowser - ディレクトリ行', () => {
  it('ディレクトリ名は <a href> で描き、cmd+click がそのまま効く', async () => {
    ;(api.list as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      directories: ['voice/jp/'],
      files: [],
      nextCursor: null,
    })

    renderBrowser('voice/')

    const link = await screen.findByRole('link', { name: /jp\// })
    expect(link.tagName).toBe('A')
    expect(link.getAttribute('href')).toBe('/storage/c1/b1/voice/jp/')
  })

  it('prefix を変えて取り直している間はプログレスバーを出す', async () => {
    const listMock = api.list as ReturnType<typeof vi.fn>
    // 1 回目 (初回 mount): 即解決
    listMock.mockResolvedValueOnce({
      directories: ['voice/jp/'],
      files: [],
      nextCursor: null,
    })
    // 2 回目 (prefix 変更後): 手動で resolve するまで pending
    let resolveSecond: (v: unknown) => void = () => {}
    listMock.mockReturnValueOnce(
      new Promise(res => { resolveSecond = res }),
    )

    const { rerender } = render(
      <MemoryRouter>
        <StorageBrowser connectionId="c1" bucket="b1" prefix="voice/" />
      </MemoryRouter>,
    )
    await screen.findByRole('link', { name: /jp\// })

    // prefix を変えると useEffect が走り 2 回目の load が始まる
    rerender(
      <MemoryRouter>
        <StorageBrowser connectionId="c1" bucket="b1" prefix="other/" />
      </MemoryRouter>,
    )

    // 2 回目が in-flight: api.list が 2 回呼ばれている
    await waitFor(() => expect(listMock).toHaveBeenCalledTimes(2))

    // 進捗バー要素 + ARIA progressbar role が出る
    expect(screen.getByRole('progressbar', { name: '読み込み中' })).toBeInTheDocument()

    // 新しいprefixのcache時刻と旧ディレクトリ内容を混在させない。
    expect(screen.queryByRole('link', { name: /jp\// })).toBeNull()

    // 解決すれば消える
    resolveSecond({ directories: [], files: [], nextCursor: null })
    await waitFor(() =>
      expect(screen.queryByRole('progressbar')).toBeNull()
    )
  })

  it('現在のディレクトリで検索すると prefix + 入力で api.list を呼ぶ', async () => {
    const listMock = api.list as ReturnType<typeof vi.fn>
    // 1 回目 (初回 mount): prefix='voice/', q=''
    listMock.mockResolvedValueOnce({
      directories: ['voice/jp/'],
      files: [],
      nextCursor: null,
    })
    // 2 回目 (検索後): prefix='voice/' + 'j' で再 fetch
    listMock.mockResolvedValueOnce({
      directories: ['voice/jp/'],
      files: [],
      nextCursor: null,
    })

    const user = userEvent.setup()
    renderBrowser('voice/')
    await screen.findByRole('link', { name: /jp\// })
    expect(listMock).toHaveBeenCalledTimes(1)
    // 初回呼び出しの prefix は 'voice/'、再帰オフ
    expect(listMock.mock.calls[0]).toEqual([{ connectionId: 'c1', bucket: 'b1', prefix: 'voice/', cursor: undefined, recursive: false, onRevalidate: expect.any(Function) }])

    // 検索 input に 'j' を入力 → debounce 後に 2 回目の list が走る
    await user.type(screen.getByLabelText('ディレクトリ内検索'), 'j')
    await waitFor(() => expect(listMock).toHaveBeenCalledTimes(2), { timeout: 1000 })
    // 2 回目の prefix は 'voice/' + 'j' = 'voice/j'
    expect(listMock.mock.calls[1]).toEqual([{ connectionId: 'c1', bucket: 'b1', prefix: 'voice/j', cursor: undefined, recursive: false, onRevalidate: expect.any(Function) }])
  })

  it('再帰チェックを入れると api.list に recursive=true を渡す', async () => {
    const listMock = api.list as ReturnType<typeof vi.fn>
    listMock.mockResolvedValueOnce({
      directories: ['voice/jp/'],
      files: [],
      nextCursor: null,
    })
    listMock.mockResolvedValueOnce({
      directories: [],
      files: [{ key: 'voice/jp/a.wav', size: 1, lastModified: null }],
      nextCursor: null,
    })

    const user = userEvent.setup()
    renderBrowser('voice/')
    await screen.findByRole('link', { name: /jp\// })
    expect(listMock.mock.calls[0]).toEqual([{ connectionId: 'c1', bucket: 'b1', prefix: 'voice/', cursor: undefined, recursive: false, onRevalidate: expect.any(Function) }])

    // 再帰チェックを ON → 同じ prefix で recursive: true で再 fetch
    await user.click(screen.getByLabelText('再帰検索'))
    await waitFor(() => expect(listMock).toHaveBeenCalledTimes(2))
    expect(listMock.mock.calls[1]).toEqual([{ connectionId: 'c1', bucket: 'b1', prefix: 'voice/', cursor: undefined, recursive: true, onRevalidate: expect.any(Function) }])
  })

  it('enables the "次" pager button when the response carries a next cursor', async () => {
    const listMock = api.list as ReturnType<typeof vi.fn>
    listMock.mockResolvedValueOnce({
      directories: [],
      files: [{ key: 'voice/a.mp3', size: 1, lastModified: null }],
      nextCursor: 'tok1',
    })

    renderBrowser('voice/')
    await screen.findByText(/a\.mp3/)

    // 応答に nextCursor があれば「次 →」ボタンが活きる。
    // 1 ページ目なので「戻る」は押せない (フォーカスは残す)、「次」は押せる。
    const nextBtn = bottomPager().getByRole('button', { name: '次のページへ' })
    expect(nextBtn).not.toHaveAttribute('aria-disabled')
    const prevBtn = bottomPager().getByRole('button', { name: '前のページへ' })
    expect(prevBtn).toHaveAttribute('aria-disabled', 'true')
  })

  it('advances to page 2 when the user clicks "次 →" and uses the next cursor', async () => {
    const listMock = api.list as ReturnType<typeof vi.fn>
    // 1 ページ目: nextCursor='tok1' で次があることを示す
    listMock.mockResolvedValueOnce({
      directories: [],
      files: [{ key: 'voice/a.mp3', size: 1, lastModified: null }],
      nextCursor: 'tok1',
    })
    // 2 ページ目: 末尾 (next なし)
    listMock.mockResolvedValueOnce({
      directories: [],
      files: [{ key: 'voice/b.mp3', size: 2, lastModified: null }],
      nextCursor: null,
    })

    const user = userEvent.setup()
    renderBrowser('voice/')
    await screen.findByText(/a\.mp3/)
    expect(listMock).toHaveBeenCalledTimes(1)

    await user.click(bottomPager().getByRole('button', { name: '次のページへ' }))

    // 2 回目の list は cursor: 'tok1' で呼ばれる。
    // forward navigation なので force:true で cache を bypass する
    // (一部の S3 互換実装で cursor が進まない問題への防衛)。
    await waitFor(() => expect(listMock).toHaveBeenCalledTimes(2))
    expect(listMock.mock.calls[1]).toEqual([
      { connectionId: 'c1', bucket: 'b1', prefix: 'voice/', cursor: 'tok1', recursive: false, force: true, onRevalidate: expect.any(Function) },
    ])

    // 表示が page 2 の中身 (b.mp3) に置き換わる
    await screen.findByText(/b\.mp3/)
    // page 2 では next が押せない (nextCursor=null)、戻るは押せる
    expect(bottomPager().getByRole('button', { name: '次のページへ' })).toHaveAttribute('aria-disabled', 'true')
    expect(bottomPager().getByRole('button', { name: '前のページへ' })).not.toHaveAttribute('aria-disabled')
  })

  it('ページ 1 → 2 → 3 とそれぞれ別の cursor で進む', async () => {
    const listMock = api.list as ReturnType<typeof vi.fn>
    // 3 ページ分用意。各 nextCursor は別物。
    listMock.mockResolvedValueOnce({
      directories: [],
      files: [{ key: 'voice/p1.mp3', size: 1, lastModified: null }],
      nextCursor: 'tok-after-p1',
    })
    listMock.mockResolvedValueOnce({
      directories: [],
      files: [{ key: 'voice/p2.mp3', size: 2, lastModified: null }],
      nextCursor: 'tok-after-p2',
    })
    listMock.mockResolvedValueOnce({
      directories: [],
      files: [{ key: 'voice/p3.mp3', size: 3, lastModified: null }],
      nextCursor: null,
    })

    const user = userEvent.setup()
    renderBrowser('voice/')
    await screen.findByText(/p1\.mp3/)
    expect(listMock.mock.calls[0]).toEqual([{ connectionId: 'c1', bucket: 'b1', prefix: 'voice/', cursor: undefined, recursive: false, onRevalidate: expect.any(Function) }])

    // p1 → p2: cursor は p1 が返した tok-after-p1。forward navigation は force:true。
    await user.click(bottomPager().getByRole('button', { name: '次のページへ' }))
    await screen.findByText(/p2\.mp3/)
    expect(listMock).toHaveBeenCalledTimes(2)
    expect(listMock.mock.calls[1]).toEqual([
      { connectionId: 'c1', bucket: 'b1', prefix: 'voice/', cursor: 'tok-after-p1', recursive: false, force: true, onRevalidate: expect.any(Function) },
    ])
    // p1 の表示は消えている
    expect(screen.queryByText(/p1\.mp3/)).toBeNull()

    // p2 → p3: cursor は p2 が返した tok-after-p2
    await user.click(bottomPager().getByRole('button', { name: '次のページへ' }))
    await screen.findByText(/p3\.mp3/)
    expect(listMock).toHaveBeenCalledTimes(3)
    expect(listMock.mock.calls[2]).toEqual([
      { connectionId: 'c1', bucket: 'b1', prefix: 'voice/', cursor: 'tok-after-p2', recursive: false, force: true, onRevalidate: expect.any(Function) },
    ])
    expect(screen.queryByText(/p2\.mp3/)).toBeNull()
  })

  it('disables 次 when the server returns a cursor identical to the one used to fetch the current page (stuck pagination)', async () => {
    const listMock = api.list as ReturnType<typeof vi.fn>
    // 1 ページ目: nextCursor='STUCK'
    listMock.mockResolvedValueOnce({
      directories: [],
      files: [{ key: 'voice/p1.mp3', size: 1, lastModified: null }],
      nextCursor: 'STUCK',
    })
    // 2 ページ目: cursor='STUCK' で取りに行ったあと、server が同じ 'STUCK' を返してきた
    // (一部の S3 互換実装でしばしば見られるバグ)。ここで「次」を押せても
    // 同じ cursor で再 fetch するだけなので末尾扱いに落としたい。
    listMock.mockResolvedValueOnce({
      directories: [],
      files: [{ key: 'voice/p2.mp3', size: 2, lastModified: null }],
      nextCursor: 'STUCK',
    })

    const user = userEvent.setup()
    renderBrowser('voice/')
    await screen.findByText(/p1\.mp3/)

    // 1 ページ目: hasNext=true (まだ STUCK で fetch していない)
    expect(bottomPager().getByRole('button', { name: '次のページへ' })).toBeEnabled()

    // 1 → 2 は forward: cache を bypass して必ずネット fetch する (force:true)
    await user.click(bottomPager().getByRole('button', { name: '次のページへ' }))
    await screen.findByText(/p2\.mp3/)
    expect(listMock).toHaveBeenCalledTimes(2)
    // page 2 の fetch は force:true で呼ばれている
    expect(listMock.mock.calls[1]).toEqual([
      { connectionId: 'c1', bucket: 'b1', prefix: 'voice/', cursor: 'STUCK', recursive: false, force: true, onRevalidate: expect.any(Function) },
    ])

    // page 2 で nextCursor=STUCK が再来 → cursor が進まない → 「次」は押せない
    expect(bottomPager().getByRole('button', { name: '次のページへ' })).toHaveAttribute('aria-disabled', 'true')
    // 案内文も出る
    expect(screen.getByText(/カーソルを進めずに同じトークン/)).toBeInTheDocument()
  })

  it('ディレクトリ行のコピーメニューに Web URL と S3 URL がある', async () => {
    ;(api.list as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      directories: ['voice/jp/'],
      files: [],
      nextCursor: null,
    })

    const user = userEvent.setup()
    renderBrowser('voice/')
    await screen.findByRole('link', { name: /jp\// })

    // 行は 1 件 (dir のみ)。ActionMenu の trigger ボタンを開く
    await user.click(screen.getByRole('button', { name: 'jp/の操作' }))

    // Web URL 項目 (jsdom の origin は http://localhost なので
    // dirWebUrl は http://localhost/storage/... になる)
    expect(screen.getByRole('menuitem', { name: /Web URLをコピー/ })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: /S3 URLをコピー/ })).toBeInTheDocument()

    // S3 URL の値が trailing slash 入りで s3://b1/voice/jp/ になっていること
    // (ActionMenu は item の value を title 属性 + 小さなプレビュー文字列に出す)
    const s3Item = screen.getByRole('menuitem', { name: /S3 URLをコピー/ })
    expect(s3Item).toHaveAttribute('title', 's3://b1/voice/jp/')
  })
})

describe('force と refresh の分離', () => {
  it('↻ はサーバーキャッシュを貫通させる (refresh: true)', async () => {
    const listMock = api.list as ReturnType<typeof vi.fn>
    listMock.mockResolvedValue({
      directories: [], files: [], nextCursor: null,
    })
    const user = userEvent.setup()
    renderBrowser('voice/')
    await waitFor(() => expect(listMock).toHaveBeenCalledTimes(1))

    await user.click(screen.getByRole('button', { name: '再読み込み' }))
    await waitFor(() => expect(listMock).toHaveBeenCalledTimes(2))
    expect(listMock).toHaveBeenNthCalledWith(2, expect.objectContaining({ refresh: true }))
  })

  it('ページ送りはサーバーキャッシュを貫通させない (force のみ)', async () => {
    const listMock = api.list as ReturnType<typeof vi.fn>
    listMock.mockResolvedValueOnce({
      directories: [], files: [{ key: 'voice/p1.mp3', size: 1, lastModified: null }],
      nextCursor: 'tok1',
    })
    listMock.mockResolvedValueOnce({
      directories: [], files: [{ key: 'voice/p2.mp3', size: 1, lastModified: null }],
      nextCursor: null,
    })
    const user = userEvent.setup()
    renderBrowser('voice/')
    await screen.findByText(/p1\.mp3/)

    await user.click(bottomPager().getByRole('button', { name: '次のページへ' }))
    await screen.findByText(/p2\.mp3/)
    const opts = itemAt(listMock.mock.calls, 1)[0] as { force?: boolean; refresh?: boolean }
    expect(opts.force).toBe(true)
    expect(opts.refresh).toBeUndefined()
  })
})

describe('更新中の表示', () => {
  it('共有キャッシュの時刻が変わっても表示中のページの取得時刻を表示する', async () => {
    const fetchedAt = '2026-10-07T00:00:00.000Z'
    ;(api.list as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      directories: ['voice/jp/'], files: [], nextCursor: null,
      cache: { fetchedAt, expiresAt: '2099-10-08T00:00:00.000Z', hit: true },
    })
    ;(api.lastFetched.list as ReturnType<typeof vi.fn>).mockReturnValue(new Date())
    const { container } = renderBrowser('voice/')

    await screen.findByRole('link', { name: /jp\// })
    expect(container.querySelector('time')).toHaveAttribute('datetime', fetchedAt)
  })

  it('再読み込み中は表示中の一覧を残し、更新中と出して件数は出さない', async () => {
    const listMock = api.list as ReturnType<typeof vi.fn>
    listMock.mockResolvedValueOnce({
      directories: ['voice/jp/'], files: [], nextCursor: null,
      cache: { fetchedAt: '2026-10-07T00:00:00.000Z', expiresAt: '2099-10-08T00:00:00.000Z', hit: true },
    })
    // 2 回目 (↻) は解決させず、読み込み中のまま留める
    let resolveRefresh: (value: unknown) => void = () => {}
    listMock.mockImplementationOnce(() => new Promise(resolve => { resolveRefresh = resolve }))

    const user = userEvent.setup()
    const { container } = renderBrowser('voice/')
    await screen.findByRole('link', { name: /jp\// })
    expect(container.querySelector('.storage-pager-summary')).toHaveTextContent('1〜1件目')

    await user.click(screen.getByRole('button', { name: '再読み込み' }))
    await waitFor(() => expect(listMock).toHaveBeenCalledTimes(2))

    expect(screen.getByRole('link', { name: /jp\// })).toBeInTheDocument()
    expect(screen.getByText('最新の情報に更新しています')).toBeInTheDocument()
    expect(container.querySelector('.storage-pager-summary')).toHaveTextContent('読み込み中…')
    expect(screen.queryByText('このパスにはオブジェクトがありません。S3では空のディレクトリと存在しないパスを区別できません。')).toBeNull()

    resolveRefresh({ directories: ['voice/en/', 'voice/jp/'], files: [], nextCursor: null })
    await screen.findByRole('link', { name: /en\// })
    expect(container.querySelector('.storage-pager-summary')).toHaveTextContent('1〜2件目')
    expect(screen.queryByText('最新の情報に更新しています')).toBeNull()
  })
})

describe('ページャの件数', () => {
  it('このページが何件目から何件目かと、続きがあるかを出す', async () => {
    const listMock = api.list as ReturnType<typeof vi.fn>
    listMock.mockResolvedValueOnce({
      directories: ['voice/a/'], files: [{ key: 'voice/p1.mp3', size: 1, lastModified: null }],
      nextCursor: 'tok1',
    })
    listMock.mockResolvedValueOnce({
      directories: [], files: [{ key: 'voice/p2.mp3', size: 1, lastModified: null }],
      nextCursor: null,
    })
    const user = userEvent.setup()
    const { container } = renderBrowser('voice/')
    await screen.findByText(/p1\.mp3/)
    expect(container.querySelector('.storage-pager-summary')).toHaveTextContent('1〜2件目（続きあり）')

    await user.click(bottomPager().getByRole('button', { name: '次のページへ' }))
    await screen.findByText(/p2\.mp3/)
    expect(container.querySelector('.storage-pager-summary')).toHaveTextContent('3〜3件目')
    expect(container.querySelector('.storage-pager-summary')).not.toHaveTextContent('続きあり')
  })
})

describe('表の上のページャ', () => {
  it('2 ページ以上あるときは、取得時刻の帯にも何件目かと前へ・次へを出し、押すとページを移る', async () => {
    const listMock = api.list as ReturnType<typeof vi.fn>
    listMock.mockResolvedValueOnce({
      directories: ['voice/a/'], files: [{ key: 'voice/p1.mp3', size: 1, lastModified: null }],
      nextCursor: 'tok1',
    })
    listMock.mockResolvedValueOnce({
      directories: [], files: [{ key: 'voice/p2.mp3', size: 1, lastModified: null }],
      nextCursor: null,
    })
    const user = userEvent.setup()
    const { container } = renderBrowser('voice/')
    await screen.findByText(/p1\.mp3/)
    const topPager = () => within(screen.getByRole('group', { name: 'ページ送り' }))
    expect(container.querySelector('.storage-top-pager')).toHaveTextContent('1〜2件目')
    expect(topPager().getByRole('button', { name: '前のページへ' })).toHaveAttribute('aria-disabled', 'true')

    await user.click(topPager().getByRole('button', { name: '次のページへ' }))
    await screen.findByText(/p2\.mp3/)
    expect(itemAt(listMock.mock.calls, 1)[0]).toMatchObject({ cursor: 'tok1' })
    expect(container.querySelector('.storage-top-pager')).toHaveTextContent('3〜3件目')
    expect(topPager().getByRole('button', { name: '次のページへ' })).toHaveAttribute('aria-disabled', 'true')
    expect(topPager().getByRole('button', { name: '前のページへ' })).not.toHaveAttribute('aria-disabled')
  })

  it('1 ページで終わるときは、表の上にページャを出さない', async () => {
    const listMock = api.list as ReturnType<typeof vi.fn>
    listMock.mockResolvedValueOnce({ directories: ['voice/a/'], files: [], nextCursor: null })
    renderBrowser('voice/')
    await screen.findByRole('link', { name: /a\// })
    expect(screen.queryByRole('group', { name: 'ページ送り' })).toBeNull()
  })
})

describe('行が無いときの文', () => {
  const emptyPage = { directories: [], files: [], nextCursor: null }

  it('前方一致の検索で一致しないと、名前の先頭から探していることを書く', async () => {
    const listMock = api.list as ReturnType<typeof vi.fn>
    listMock.mockResolvedValue(emptyPage)
    const user = userEvent.setup()
    renderBrowser('voice/')
    await waitFor(() => expect(listMock).toHaveBeenCalledTimes(1))
    await user.type(screen.getByRole('searchbox'), 'wav')

    expect(await screen.findByText('「wav」で始まる名前はありません。検索は名前の先頭との一致（前方一致）です。')).toBeInTheDocument()
  })

  it('再帰検索で一致しないと、サブディレクトリの名前から入力するよう書く', async () => {
    const listMock = api.list as ReturnType<typeof vi.fn>
    listMock.mockResolvedValue(emptyPage)
    const user = userEvent.setup()
    renderBrowser('voice/')
    await waitFor(() => expect(listMock).toHaveBeenCalledTimes(1))
    await user.click(screen.getByRole('checkbox', { name: '再帰検索' }))
    await user.type(screen.getByRole('searchbox'), 'utt')

    expect(await screen.findByText(/このディレクトリから「utt」で始まるパスはありません。.*ディレクトリ名から入力します/)).toBeInTheDocument()
  })

  it('バケットの直下で行が無ければ、バケットは空と書く', async () => {
    ;(api.list as ReturnType<typeof vi.fn>).mockResolvedValue(emptyPage)
    renderBrowser('')
    expect(await screen.findByText('バケットは空です。')).toBeInTheDocument()
  })

  it('ディレクトリで行が無ければ、空のディレクトリと存在しないパスを区別できないと書く', async () => {
    ;(api.list as ReturnType<typeof vi.fn>).mockResolvedValue(emptyPage)
    renderBrowser('no/such/path/')
    expect(await screen.findByText('このパスにはオブジェクトがありません。S3では空のディレクトリと存在しないパスを区別できません。')).toBeInTheDocument()
  })
})

describe('一覧の取得の失敗', () => {
  it('1ページ目から失敗すると、空の表とページャを出さず、再試行つきのエラーだけを出す', async () => {
    const listMock = api.list as ReturnType<typeof vi.fn>
    listMock.mockRejectedValueOnce(new ApiError({ status: 502, code: 'storage_unavailable', message: 'storage service error' }))
    listMock.mockResolvedValueOnce({ directories: ['voice/jp/'], files: [], nextCursor: null })
    const user = userEvent.setup()
    const { container } = renderBrowser('voice/')

    expect(await screen.findByText('storage service error')).toBeInTheDocument()
    expect(screen.queryByRole('table')).toBeNull()
    expect(container.querySelector('.storage-pager')).toBeNull()
    expect(screen.queryByRole('button', { name: '再読み込み' })).toBeNull()

    await user.click(screen.getByRole('button', { name: '再試行' }))
    expect(await screen.findByRole('link', { name: /jp\// })).toBeInTheDocument()
    expect(screen.queryByText('storage service error')).toBeNull()
  })

  it('送り直しても同じ答えになる失敗 (4xx) には再試行を出さない', async () => {
    ;(api.list as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
      new ApiError({ status: 403, code: 'capability_disabled', message: '"List" is disabled for this connection' }),
    )
    renderBrowser('voice/')
    expect(await screen.findByText('"List" is disabled for this connection')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '再試行' })).toBeNull()
  })

  it('バケットが無い・キーが通らない失敗は、この場所を開けないことを親へ知らせる', async () => {
    const failure = new ApiError({ status: 404, code: 'bucket_not_found', message: 'bucket not found' })
    ;(api.list as ReturnType<typeof vi.fn>).mockRejectedValueOnce(failure)
    const onLocationListing = vi.fn()
    render(
      <MemoryRouter>
        <StorageBrowser connectionId="c1" bucket="no-such-bucket" prefix="" onLocationListing={onLocationListing} />
      </MemoryRouter>,
    )
    await waitFor(() => expect(onLocationListing).toHaveBeenLastCalledWith({
      kind: 'unavailable', failure: { message: 'bucket not found', code: 'bucket_not_found', status: 404 },
    }))
  })

  it('S3 が止まっている失敗は、開けないのではなく読めなかったと親へ知らせ、一覧の場所に出す', async () => {
    ;(api.list as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
      new ApiError({ status: 502, code: 'storage_unavailable', message: 'storage service error' }),
    )
    const onLocationListing = vi.fn()
    render(
      <MemoryRouter>
        <StorageBrowser connectionId="c1" bucket="b1" prefix="" onLocationListing={onLocationListing} />
      </MemoryRouter>,
    )
    expect(await screen.findByText('storage service error')).toBeInTheDocument()
    // 親へ知らせるのは描いたあとの effect なので、届くまで待つ。
    await waitFor(() => expect(onLocationListing).toHaveBeenLastCalledWith({
      kind: 'failed', failure: { message: 'storage service error', code: 'storage_unavailable', status: 502 },
    }))
  })
})
