import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { api } from '../lib/api/client'
import StorageIndex from './StorageIndex'
import { ConnectionContext } from '../lib/connectionContext'
import { connectionFixture } from '../tests/connectionFixture'

vi.mock('../components/ConnectionSwitcher', () => ({ ConnectionSwitcher: () => null }))

const oldFetchedAt = '2026-10-07T00:00:00.000Z'
const newFetchedAt = '2026-10-08T00:00:00.000Z'
const bucketList = (name: string, fetchedAt: string) => ({
  buckets: [{ name, creationDate: null }],
  cache: { fetchedAt, expiresAt: '2099-10-08T00:00:00.000Z', hit: true },
})

function deferred<Value>() {
  let resolve!: (value: Value) => void
  const promise = new Promise<Value>(accept => { resolve = accept })
  return { promise, resolve }
}

afterEach(() => vi.restoreAllMocks())

function renderIndex() {
  vi.spyOn(api, 'tags').mockResolvedValue([])
  vi.spyOn(api, 'tagAssignments').mockResolvedValue({})
  vi.spyOn(api, 'settings').mockResolvedValue({})
  return render(
    <MemoryRouter>
      <ConnectionContext.Provider value={connectionFixture('c1')}><StorageIndex connectionId="c1" /></ConnectionContext.Provider>
    </MemoryRouter>,
  )
}

describe('バケット一覧の鮮度', () => {
  it('表示中の一覧のS3取得時刻を表示する', async () => {
    vi.spyOn(api, 'buckets').mockResolvedValue(bucketList('old-bucket', oldFetchedAt))
    vi.spyOn(api, 'favorites').mockResolvedValue([])
    vi.spyOn(api.lastFetched, 'buckets').mockReturnValue(new Date(newFetchedAt))
    const { container } = renderIndex()

    await screen.findByRole('link', { name: 'old-bucket' })
    expect(container.querySelector('time')).toHaveAttribute('datetime', oldFetchedAt)
  })

  it('お気に入りが遅れて届いても再取得済みの一覧を古い一覧へ戻さない', async () => {
    const fresh = deferred<ReturnType<typeof bucketList>>()
    const favorites = deferred<string[]>()
    vi.spyOn(api, 'buckets').mockImplementation(async (_connectionId, options) => {
      options?.onRevalidate?.(fresh.promise)
      return bucketList('old-bucket', oldFetchedAt)
    })
    vi.spyOn(api, 'favorites').mockReturnValue(favorites.promise)
    vi.spyOn(api.lastFetched, 'buckets').mockReturnValue(new Date(newFetchedAt))
    const { container } = renderIndex()

    await act(async () => fresh.resolve(bucketList('new-bucket', newFetchedAt)))
    await act(async () => favorites.resolve([]))

    await waitFor(() => expect(screen.getByRole('link', { name: 'new-bucket' })).toBeInTheDocument())
    expect(screen.queryByRole('link', { name: 'old-bucket' })).toBeNull()
    expect(container.querySelector('time')).toHaveAttribute('datetime', newFetchedAt)
  })

  it('再読み込みを押すと、取り直しが終わるまでボタンが押せず「更新中」が出る', async () => {
    const refreshed = deferred<ReturnType<typeof bucketList>>()
    vi.spyOn(api, 'buckets').mockImplementation(async (_connectionId, options) =>
      options?.refresh ? refreshed.promise : bucketList('old-bucket', oldFetchedAt))
    vi.spyOn(api, 'favorites').mockResolvedValue([])
    const user = userEvent.setup()
    renderIndex()
    await screen.findByRole('link', { name: 'old-bucket' })

    const reload = screen.getByRole('button', { name: '再読み込み' })
    await user.click(reload)

    expect(reload).toBeDisabled()
    expect(screen.getByText('更新中')).toBeInTheDocument()
    // 取り直しの間も、表示中の一覧は消さない。
    expect(screen.getByRole('link', { name: 'old-bucket' })).toBeInTheDocument()

    await act(async () => refreshed.resolve(bucketList('new-bucket', newFetchedAt)))
    await screen.findByRole('link', { name: 'new-bucket' })
    expect(reload).toBeEnabled()
    expect(screen.queryByText('更新中')).toBeNull()
  })
})
