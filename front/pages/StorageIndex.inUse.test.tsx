import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { api } from '../lib/api/client'
import { STORAGE_CACHE_FIXTURE } from '../lib/api/fixtures'
import StorageIndex from './StorageIndex'
import { SignedInAs } from '../tests/SignedInAs'
import type { BuiltInRole } from '../tests/authAsRole'
import { ConnectionContext } from '../lib/connectionContext'
import { connectionFixture } from '../tests/connectionFixture'

vi.mock('../components/ConnectionSwitcher', () => ({ ConnectionSwitcher: () => null }))

afterEach(() => vi.restoreAllMocks())

function renderIndex(favorites: string[], { role = 'curator' }: { role?: BuiltInRole } = {}) {
  vi.spyOn(api, 'buckets').mockResolvedValue({
    buckets: [{ name: 'bucket-a', creationDate: null }, { name: 'bucket-b', creationDate: null }],
    cache: STORAGE_CACHE_FIXTURE,
  })
  vi.spyOn(api, 'favorites').mockResolvedValue(favorites)
  vi.spyOn(api, 'tags').mockResolvedValue([])
  vi.spyOn(api, 'tagAssignments').mockResolvedValue({})
  vi.spyOn(api, 'settings').mockResolvedValue({})
  return render(
    <MemoryRouter>
      <SignedInAs role={role}>
        <ConnectionContext.Provider value={connectionFixture('c1')}><StorageIndex connectionId="c1" /></ConnectionContext.Provider>
      </SignedInAs>
    </MemoryRouter>,
  )
}

const section = (heading: string) => screen.getByRole('heading', { name: heading }).closest('section')!
const pinOf = (bucketName: string, scope: HTMLElement = document.body) =>
  within(scope).getByRole('button', { name: `${bucketName}をピン留め` })

describe('バケット一覧の使用中', () => {
  it('使用中が 0 件のときは見出しを「バケット」にし、ピン留めが全員で共有されることを添える', async () => {
    renderIndex([])
    await screen.findByRole('link', { name: 'bucket-a' })

    expect(screen.getByRole('heading', { name: 'バケット' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'その他のバケット' })).toBeNull()
    expect(screen.getByText('ピン留めしたバケットは上にまとまります。ピン留めは全員で共有されます。')).toBeInTheDocument()
  })

  it('使用中が 1 件以上なら「現在使っているバケット」と「その他のバケット」に分ける', async () => {
    renderIndex(['bucket-a'])
    await screen.findByRole('link', { name: 'bucket-a' })

    expect(within(section('現在使っているバケット')).getByRole('link', { name: 'bucket-a' })).toBeInTheDocument()
    expect(within(section('その他のバケット')).getByRole('link', { name: 'bucket-b' })).toBeInTheDocument()
    expect(screen.queryByText(/ピン留めは全員で共有されます/)).toBeNull()
  })

  it('列見出しの「In use」を画面に出す', async () => {
    renderIndex([])
    await screen.findByRole('link', { name: 'bucket-a' })

    const header = screen.getByRole('columnheader', { name: 'In use' })
    expect(header.querySelector('.sr-only')).toBeNull()
  })

  it('使用中のバケットのピンは押された状態になり、名前は状態で変わらない', async () => {
    renderIndex(['bucket-a'])
    await screen.findByRole('link', { name: 'bucket-a' })

    expect(pinOf('bucket-a')).toHaveAttribute('aria-pressed', 'true')
    expect(pinOf('bucket-b')).toHaveAttribute('aria-pressed', 'false')
    expect(pinOf('bucket-a')).toHaveAttribute('title', '使用中から外す')
    expect(pinOf('bucket-b')).toHaveAttribute('title', '現在使っているバケットに追加')
  })

  it('Space でピンを切り替えると、行が移った先の同じバケットのピンにフォーカスが残る', async () => {
    vi.spyOn(api, 'addFavorite').mockResolvedValue(undefined)
    vi.spyOn(api, 'removeFavorite').mockResolvedValue(undefined)
    const user = userEvent.setup()
    renderIndex([])
    await screen.findByRole('link', { name: 'bucket-a' })

    pinOf('bucket-a').focus()
    await user.keyboard(' ')

    const added = pinOf('bucket-a', section('現在使っているバケット'))
    expect(added).toHaveAttribute('aria-pressed', 'true')
    expect(added).toHaveFocus()
    expect(api.addFavorite).toHaveBeenCalledWith('c1', 'bucket-a')

    await user.keyboard(' ')

    const removed = pinOf('bucket-a', section('バケット'))
    expect(removed).toHaveAttribute('aria-pressed', 'false')
    expect(removed).toHaveFocus()
    expect(api.removeFavorite).toHaveBeenCalledWith('c1', 'bucket-a')
  })

  it('使用中の保存に失敗すると行が元の表へ戻り、フォーカスもそのピンに戻る', async () => {
    vi.spyOn(api, 'addFavorite').mockRejectedValue(new Error('favorite failed'))
    const user = userEvent.setup()
    renderIndex([])
    await screen.findByRole('link', { name: 'bucket-a' })

    await user.click(pinOf('bucket-a'))

    expect(await screen.findByText('favorite failed')).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByRole('heading', { name: '現在使っているバケット' })).toBeNull())
    const restored = pinOf('bucket-a')
    expect(restored).toHaveAttribute('aria-pressed', 'false')
    expect(restored).toHaveFocus()
  })

  it('使用中を変える権限が無い人には、ピンを無効にし、表が見るだけであることを書く', async () => {
    renderIndex(['bucket-a'], { role: 'viewer' })
    await screen.findByRole('link', { name: 'bucket-a' })
    expect(pinOf('bucket-a')).toBeDisabled()
    expect(pinOf('bucket-b')).toBeDisabled()
    expect(screen.getByText('表示のみです。変更には「Favorites: 編集」の権限が必要です。')).toBeInTheDocument()
  })
})
