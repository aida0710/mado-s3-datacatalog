import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { api } from '../lib/api/client'
import { StorageBrowser } from './StorageBrowser'

afterEach(() => vi.restoreAllMocks())

/** 表の下のページャ。表の上 (取得時刻の帯) にも同じ名前の前へ・次へがあるので、下のほうに絞って押す。 */
function bottomPager() {
  return within(screen.getByRole('navigation', { name: 'ページ送り' }))
}

describe('StorageBrowser タグ', () => {
  it('一覧取得後にタグをバッチ取得してバッジ表示する', async () => {
    vi.spyOn(api, 'list').mockResolvedValue({
      directories: [], files: [{ key: 'a.txt', size: 1, lastModified: null }],
      nextCursor: null,
      cache: { fetchedAt: '2026-09-16T00:00:00.000Z', expiresAt: '2026-09-17T00:00:00.000Z', hit: false },
    })
    vi.spyOn(api, 'tags').mockResolvedValue([{ id: 't1', name: '重要', color: '#ff0000' }])
    vi.spyOn(api, 'tagAssignments').mockImplementation(async ({ kind }): Promise<Record<string, string[]>> =>
      kind === 'file' ? { 'a.txt': ['t1'] } : {})
    vi.spyOn(api, 'lastFetched', 'get').mockReturnValue({
      list: () => null, readme: () => null, tar: () => null, buckets: () => null,
    })

    render(
      <MemoryRouter>
        <StorageBrowser connectionId="c1" bucket="bkt" prefix="" />
      </MemoryRouter>,
    )
    // 「重要」は TagFilterBar の候補チップと EntryTable の行バッジの両方に
    // 出現するため、findByText (単数) だと "Found multiple elements" になる。
    // ここでは「少なくとも 1 箇所にバッジ表示されている」ことだけを確認する。
    const badges = await screen.findAllByText('重要')
    expect(badges.length).toBeGreaterThan(0)
  })

  it('タグチップを選ぶと一致しない行が隠れる', async () => {
    vi.spyOn(api, 'list').mockResolvedValue({
      directories: [],
      files: [
        { key: 'a.txt', size: 1, lastModified: null },
        { key: 'b.txt', size: 1, lastModified: null },
      ],
      nextCursor: null,
      cache: { fetchedAt: '2026-09-16T00:00:00.000Z', expiresAt: '2026-09-17T00:00:00.000Z', hit: false },
    })
    vi.spyOn(api, 'tags').mockResolvedValue([{ id: 't1', name: '重要', color: '#ff0000' }])
    vi.spyOn(api, 'tagAssignments').mockImplementation(async ({ kind }): Promise<Record<string, string[]>> =>
      kind === 'file' ? { 'a.txt': ['t1'] } : {})
    vi.spyOn(api, 'lastFetched', 'get').mockReturnValue({
      list: () => null, readme: () => null, tar: () => null, buckets: () => null,
    })

    render(
      <MemoryRouter>
        <StorageBrowser connectionId="c1" bucket="bkt" prefix="" />
      </MemoryRouter>,
    )
    await waitFor(() => expect(screen.getByText('a.txt')).toBeInTheDocument())
    expect(screen.getByText('b.txt')).toBeInTheDocument()

    const { fireEvent } = await import('@testing-library/react')
    fireEvent.click(screen.getByRole('button', { name: '重要' }))

    expect(screen.getByText('a.txt')).toBeInTheDocument()
    expect(screen.queryByText('b.txt')).not.toBeInTheDocument()
  })

  it('絞り込むと、ページャに何件中何件を表示しているかを出す', async () => {
    vi.spyOn(api, 'list').mockResolvedValue({
      directories: [],
      files: [
        { key: 'a.txt', size: 1, lastModified: null },
        { key: 'b.txt', size: 1, lastModified: null },
      ],
      nextCursor: null,
      cache: { fetchedAt: '2026-09-16T00:00:00.000Z', expiresAt: '2026-09-17T00:00:00.000Z', hit: false },
    })
    vi.spyOn(api, 'tags').mockResolvedValue([{ id: 't1', name: '重要', color: '#ff0000' }])
    vi.spyOn(api, 'tagAssignments').mockImplementation(async ({ kind }): Promise<Record<string, string[]>> =>
      kind === 'file' ? { 'a.txt': ['t1'] } : {})

    const { container } = render(
      <MemoryRouter>
        <StorageBrowser connectionId="c1" bucket="bkt" prefix="" />
      </MemoryRouter>,
    )
    await waitFor(() => expect(screen.getByRole('button', { name: '重要' })).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: '重要' }))

    expect(screen.getByText('このページをタグで絞り込み')).toBeInTheDocument()
    expect(container.querySelector('.storage-pager-summary')).toHaveTextContent('1〜2件目のうち1件を表示')
  })

  it('次のページに選んだタグの行が無くても、選んだタグを帯に残し、隠れた件数とクリアを出す', async () => {
    vi.spyOn(api, 'list')
      .mockResolvedValueOnce({
        directories: [], files: [{ key: 'a.txt', size: 1, lastModified: null }], nextCursor: 'tok1',
        cache: { fetchedAt: '2026-09-16T00:00:00.000Z', expiresAt: '2026-09-17T00:00:00.000Z', hit: false },
      })
      .mockResolvedValueOnce({
        directories: [], files: [{ key: 'b.txt', size: 1, lastModified: null }], nextCursor: null,
        cache: { fetchedAt: '2026-09-16T00:00:00.000Z', expiresAt: '2026-09-17T00:00:00.000Z', hit: false },
      })
    vi.spyOn(api, 'tags').mockResolvedValue([{ id: 't1', name: '重要', color: '#ff0000' }])
    vi.spyOn(api, 'tagAssignments').mockImplementation(async ({ kind, paths }): Promise<Record<string, string[]>> =>
      kind === 'file' && paths.includes('a.txt') ? { 'a.txt': ['t1'] } : {})

    render(
      <MemoryRouter>
        <StorageBrowser connectionId="c1" bucket="bkt" prefix="" />
      </MemoryRouter>,
    )
    await waitFor(() => expect(screen.getByRole('button', { name: '重要' })).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: '重要' }))
    fireEvent.click(bottomPager().getByRole('button', { name: '次のページへ' }))

    expect(await screen.findByText('このページにはタグの絞り込みに一致する行がありません（1件を非表示）。')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '重要' })).toHaveAttribute('aria-pressed', 'true')

    fireEvent.click(within(screen.getByText(/1件を非表示/).closest('p')!).getByRole('button', { name: 'クリア' }))
    expect(await screen.findByText('b.txt')).toBeInTheDocument()
  })

  it('タグの絞り込みの隣に、今の場所の配下をタグ検索で探す画面へのリンクを出す', async () => {
    vi.spyOn(api, 'list').mockResolvedValue({
      directories: [], files: [{ key: 'data/a.txt', size: 1, lastModified: null }],
      nextCursor: null,
      cache: { fetchedAt: '2026-09-16T00:00:00.000Z', expiresAt: '2026-09-17T00:00:00.000Z', hit: false },
    })
    vi.spyOn(api, 'tags').mockResolvedValue([{ id: 't1', name: '重要', color: '#ff0000' }])
    vi.spyOn(api, 'tagAssignments').mockImplementation(async ({ kind }): Promise<Record<string, string[]>> =>
      kind === 'file' ? { 'data/a.txt': ['t1'] } : {})
    vi.spyOn(api, 'lastFetched', 'get').mockReturnValue({
      list: () => null, readme: () => null, tar: () => null, buckets: () => null,
    })

    render(
      <MemoryRouter>
        <StorageBrowser connectionId="c1" bucket="bkt" prefix="data/" />
      </MemoryRouter>,
    )
    const link = await screen.findByRole('link', { name: '配下全体をタグで探す' })
    expect(link).toHaveAttribute('href', '/storage/c1/?view=tags&bucket=bkt&prefix=data%2F')
  })
})
