import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { api } from '../lib/api/client'
import { CONNECTION_SETTINGS_FIXTURE, PRICING_FIXTURE, STORAGE_CACHE_FIXTURE } from '../lib/api/fixtures'
import { ALL_CAPABILITIES_ON, type Connection, type ListBuckets } from '../lib/api/types'
import { ConnectionContext } from '../lib/connectionContext'
import { SignedInAs } from '../tests/SignedInAs'
import type { BuiltInRole } from '../tests/authAsRole'
import { ConnectionSwitcher } from './ConnectionSwitcher'

afterEach(() => vi.restoreAllMocks())

function makeConnection(id: string, name: string): Connection {
  return {
    id,
    name,
    endpoint: `https://${id}.example.com`,
    region: 'auto',
    accessKeyIdMasked: '****',
    forcePathStyle: true,
    listObjectsVersion: 'v2',
    capabilities: ALL_CAPABILITIES_ON,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    isDefault: false,
    visibility: { mode: 'public', allowedUsers: [] },
    ...CONNECTION_SETTINGS_FIXTURE,
    scanEnabled: true,
    listCacheTtlSec: 86400,
    pricing: PRICING_FIXTURE,
  }
}

const research = makeConnection('c1', 'Research storage')
const archive = makeConnection('c2', 'Archive storage')

const bucketList = (...names: string[]): ListBuckets => ({
  buckets: names.map(name => ({ name, creationDate: null })),
  cache: STORAGE_CACHE_FIXTURE,
})

function deferred<Value>() {
  let resolve!: (value: Value) => void
  const promise = new Promise<Value>(accept => { resolve = accept })
  return { promise, resolve }
}

function CurrentLocation() {
  const location = useLocation()
  return <output aria-label="current location">{location.pathname}</output>
}

function renderSwitcher(startPath: string, role: BuiltInRole = 'admin') {
  vi.spyOn(api, 'listConnections').mockResolvedValue([archive, research])
  const page = <><ConnectionSwitcher /><CurrentLocation /></>
  return render(
    <SignedInAs role={role}>
      <MemoryRouter initialEntries={[startPath]}>
        <ConnectionContext.Provider value={research}>
          <Routes>
            <Route path="/storage/:connectionId/:bucket/*" element={page} />
            <Route path="/storage/:connectionId/" element={page} />
          </Routes>
        </ConnectionContext.Provider>
      </MemoryRouter>
    </SignedInAs>,
  )
}

const currentLocation = () => screen.getByRole('status', { name: 'current location' }).textContent

async function openMenu(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: /Connection/ }))
  await screen.findByRole('menuitemradio', { name: /Archive storage/ })
}

describe('ConnectionSwitcher', () => {
  it('今の接続もチェックを付けて一覧に出す', async () => {
    const user = userEvent.setup()
    renderSwitcher('/storage/c1/')
    await openMenu(user)

    expect(screen.getByRole('menuitemradio', { name: /Research storage/ })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('menuitemradio', { name: /Archive storage/ })).toHaveAttribute('aria-checked', 'false')
  })

  it('「接続を管理…」は、スクロールする接続の一覧の外に置き、接続の一覧の画面を開く', async () => {
    const user = userEvent.setup()
    renderSwitcher('/storage/c1/')
    await openMenu(user)

    const list = screen.getByRole('group', { name: 'Connections' })
    const manage = screen.getByRole('menuitem', { name: '接続を管理…' })
    expect(list).toContainElement(screen.getByRole('menuitemradio', { name: /Archive storage/ }))
    expect(list).not.toContainElement(manage)
    expect(manage).toHaveAttribute('href', '/settings/connections')
  })

  it.each<BuiltInRole>(['viewer', 'curator', 'operator'])('接続を管理できない %s には「接続を管理…」を出さない', async role => {
    const user = userEvent.setup()
    renderSwitcher('/storage/c1/', role)
    await openMenu(user)

    expect(screen.queryByRole('menuitem', { name: '接続を管理…' })).not.toBeInTheDocument()
  })

  it('バケットの中で切り替えると、切り替え先に同じバケットがあれば同じ場所を開く', async () => {
    const buckets = vi.spyOn(api, 'buckets').mockResolvedValue(bucketList('example-bucket', 'other-bucket'))
    const user = userEvent.setup()
    renderSwitcher('/storage/c1/example-bucket/samples/train/')
    await openMenu(user)

    await user.click(screen.getByRole('menuitemradio', { name: /Archive storage/ }))

    await waitFor(() => expect(currentLocation()).toBe('/storage/c2/example-bucket/samples/train/'))
    expect(buckets).toHaveBeenCalledWith('c2')
    expect(screen.queryByRole('menu')).toBeNull()
  })

  it('切り替え先に同じバケットが無ければ、切り替え先のバケット一覧を開く', async () => {
    vi.spyOn(api, 'buckets').mockResolvedValue(bucketList('other-bucket'))
    const user = userEvent.setup()
    renderSwitcher('/storage/c1/example-bucket/samples/train/')
    await openMenu(user)

    await user.click(screen.getByRole('menuitemradio', { name: /Archive storage/ }))

    await waitFor(() => expect(currentLocation()).toBe('/storage/c2/'))
  })

  it('切り替え先のバケットの一覧が取れなければ、切り替え先のバケット一覧を開く', async () => {
    vi.spyOn(api, 'buckets').mockRejectedValue(new Error('storage service error'))
    const user = userEvent.setup()
    renderSwitcher('/storage/c1/example-bucket/samples/')
    await openMenu(user)

    await user.click(screen.getByRole('menuitemradio', { name: /Archive storage/ }))

    await waitFor(() => expect(currentLocation()).toBe('/storage/c2/'))
  })

  it('同じバケットがあるかを確かめている間は、その項目に出す', async () => {
    const pending = deferred<ListBuckets>()
    vi.spyOn(api, 'buckets').mockReturnValue(pending.promise)
    const user = userEvent.setup()
    renderSwitcher('/storage/c1/example-bucket/samples/')
    await openMenu(user)

    await user.click(screen.getByRole('menuitemradio', { name: /Archive storage/ }))

    const item = screen.getByRole('menuitemradio', { name: /Archive storage/ })
    expect(item).toHaveAttribute('aria-busy', 'true')
    expect(item).toHaveTextContent('example-bucketがあるか確認中…')
    await act(async () => pending.resolve(bucketList('example-bucket')))
    await waitFor(() => expect(currentLocation()).toBe('/storage/c2/example-bucket/samples/'))
  })

  it('確かめている間にメニューを閉じたら、あとで結果が届いても移らない', async () => {
    const pending = deferred<ListBuckets>()
    vi.spyOn(api, 'buckets').mockReturnValue(pending.promise)
    const user = userEvent.setup()
    renderSwitcher('/storage/c1/example-bucket/samples/')
    await openMenu(user)

    await user.click(screen.getByRole('menuitemradio', { name: /Archive storage/ }))
    await user.keyboard('{Escape}')
    await act(async () => pending.resolve(bucketList('example-bucket')))

    expect(currentLocation()).toBe('/storage/c1/example-bucket/samples/')
  })

  it('バケットの外で切り替えると、一覧を確かめずに切り替え先のバケット一覧を開く', async () => {
    const buckets = vi.spyOn(api, 'buckets')
    const user = userEvent.setup()
    renderSwitcher('/storage/c1/')
    await openMenu(user)

    await user.click(screen.getByRole('menuitemradio', { name: /Archive storage/ }))

    expect(currentLocation()).toBe('/storage/c2/')
    expect(buckets).not.toHaveBeenCalled()
  })

  it('今の接続を選ぶと、移らずにメニューを閉じる', async () => {
    const user = userEvent.setup()
    renderSwitcher('/storage/c1/example-bucket/')
    await openMenu(user)

    await user.click(screen.getByRole('menuitemradio', { name: /Research storage/ }))

    expect(screen.queryByRole('menu')).toBeNull()
    expect(currentLocation()).toBe('/storage/c1/example-bucket/')
  })
})

// 行の操作のメニュー (ActionMenu) と同じキーボード操作。
describe('ConnectionSwitcher - キーボード', () => {
  const trigger = () => screen.getByRole('button', { name: /Connection/ })

  it('Enter で開くと、一覧を読み終えてから最初の接続へ移り、↓ ↑ Home End で「接続を管理…」まで移る', async () => {
    const user = userEvent.setup()
    renderSwitcher('/storage/c1/')
    trigger().focus()
    await user.keyboard('{Enter}')

    const archiveItem = await screen.findByRole('menuitemradio', { name: /Archive storage/ })
    await waitFor(() => expect(archiveItem).toHaveFocus())
    await user.keyboard('{ArrowDown}')
    expect(screen.getByRole('menuitemradio', { name: /Research storage/ })).toHaveFocus()
    await user.keyboard('{ArrowDown}')
    expect(screen.getByRole('menuitem', { name: '接続を管理…' })).toHaveFocus()
    await user.keyboard('{ArrowDown}')
    expect(archiveItem).toHaveFocus()
    await user.keyboard('{End}')
    expect(screen.getByRole('menuitem', { name: '接続を管理…' })).toHaveFocus()
    await user.keyboard('{Home}')
    expect(archiveItem).toHaveFocus()
  })

  it('閉じたボタンで ↑ を押すと、最後の項目を選んで開く', async () => {
    const user = userEvent.setup()
    renderSwitcher('/storage/c1/')
    trigger().focus()
    await user.keyboard('{ArrowUp}')

    await waitFor(() => expect(screen.getByRole('menuitem', { name: '接続を管理…' })).toHaveFocus())
  })

  // Tab で項目へ入ってから Escape を押すと、項目と一緒にフォーカスが消えて文書の先頭へ戻っていた (browse-17)。
  it('項目の中で Escape を押すと、メニューを閉じてボタンへ戻り、先に待っていた Escape の受け手には止めた印を付ける', async () => {
    const user = userEvent.setup()
    // メニューより先に document で Escape を待つ受け手 (開いているプレビューのドロワー)。
    const earlierListener = vi.fn((event: KeyboardEvent) => event.defaultPrevented)
    document.addEventListener('keydown', earlierListener)
    renderSwitcher('/storage/c1/')
    trigger().focus()
    await user.keyboard('{Enter}')
    await waitFor(() => expect(screen.getByRole('menuitemradio', { name: /Archive storage/ })).toHaveFocus())
    await user.keyboard('{Escape}')
    document.removeEventListener('keydown', earlierListener)

    expect(screen.queryByRole('menu')).toBeNull()
    expect(trigger()).toHaveFocus()
    expect(earlierListener).toHaveLastReturnedWith(true)
  })

  it('項目は Tab の止まり先にせず、Tab でメニューを閉じる', async () => {
    const user = userEvent.setup()
    renderSwitcher('/storage/c1/')
    await openMenu(user)
    for (const item of [...screen.getAllByRole('menuitemradio'), screen.getByRole('menuitem', { name: '接続を管理…' })]) {
      expect(item).toHaveAttribute('tabindex', '-1')
    }
    await user.tab()

    expect(screen.queryByRole('menu')).toBeNull()
  })

  it('一覧を読み込む間にキーボードで開いて閉じたら、次にマウスで開いたときは項目へ移らない', async () => {
    const pending = deferred<Connection[]>()
    const user = userEvent.setup()
    renderSwitcher('/storage/c1/')
    vi.mocked(api.listConnections).mockReturnValue(pending.promise)
    trigger().focus()
    await user.keyboard('{Enter}')
    await user.keyboard('{Escape}')
    await act(async () => pending.resolve([archive, research]))

    await user.click(trigger())
    await screen.findByRole('menuitemradio', { name: /Archive storage/ })
    expect(trigger()).toHaveFocus()
  })

  it('今の接続を選ぶと、メニューを閉じてボタンへフォーカスを戻す', async () => {
    const user = userEvent.setup()
    renderSwitcher('/storage/c1/example-bucket/')
    trigger().focus()
    await user.keyboard('{Enter}')
    await waitFor(() => expect(screen.getByRole('menuitemradio', { name: /Archive storage/ })).toHaveFocus())
    await user.keyboard('{ArrowDown}{Enter}')

    expect(screen.queryByRole('menu')).toBeNull()
    expect(trigger()).toHaveFocus()
  })
})
