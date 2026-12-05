import { CONNECTION_SETTINGS_FIXTURE, PRICING_FIXTURE } from '../lib/api/fixtures'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest'
import ConnectionsPage from './ConnectionsPage'
import { api } from '../lib/api/client'
import { ALL_CAPABILITIES_ON } from '../lib/api/types'
import { SignedInAs } from '../tests/SignedInAs'

vi.mock('../lib/api/client', async importOriginal => {
  const mod = await importOriginal<typeof import('../lib/api/client')>()
  return {
    api: {
      ...mod.api,
      listConnections: vi.fn(),
      setDefaultConnection: vi.fn(),
      updateConnection: vi.fn(),
    },
  }
})

afterEach(() => vi.clearAllMocks())

// 広い画面の形 (操作のボタンが行に並ぶ) で描く。テストの matchMedia は既定でどのクエリにも
// 一致する (= 狭い画面) ので、幅のクエリに一致しないようにする。
let matchMedia: MockInstance<typeof window.matchMedia>
beforeEach(() => {
  matchMedia = vi.spyOn(window, 'matchMedia').mockImplementation(query => ({
    matches: false, media: query, onchange: null,
    addListener: () => {}, removeListener: () => {},
    addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false,
  }))
})
afterEach(() => matchMedia.mockRestore())

const connection = (id: string, isDefault: boolean) => ({
  id, name: id, endpoint: 'http://e', region: 'r', accessKeyIdMasked: 'x…y',
  forcePathStyle: false, listObjectsVersion: 'v2' as const,
  capabilities: ALL_CAPABILITIES_ON,
  createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z', isDefault,
  visibility: { mode: 'public' as const, allowedUsers: [] },
  ...CONNECTION_SETTINGS_FIXTURE,
  scanEnabled: true, listCacheTtlSec: 86400,
  pricing: PRICING_FIXTURE,
})

/** 行の「⋯」のメニューを開いて、項目を選ぶ。 */
async function chooseRowAction(connectionName: string, actionLabel: string) {
  fireEvent.click(await screen.findByRole('button', { name: `${connectionName}の操作` }))
  fireEvent.click(await screen.findByRole('menuitem', { name: actionLabel }))
}

describe('ConnectionsPage デフォルト切り替え', () => {
  it('デフォルトの行はバッジと「⋯」の中に外す操作、ほかの行は「⋯」の中にデフォルトにする操作が出る', async () => {
    vi.mocked(api.listConnections).mockResolvedValue([connection('a', true), connection('b', false)])
    render(<SignedInAs role="admin"><MemoryRouter><ConnectionsPage /></MemoryRouter></SignedInAs>)
    await waitFor(() => expect(screen.getByText('デフォルト')).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: 'aの操作' }))
    expect(screen.getByRole('menu').textContent).toBe('デフォルトを外す削除')
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' })
    fireEvent.click(screen.getByRole('button', { name: 'bの操作' }))
    expect(screen.getByRole('menu').textContent).toBe('デフォルトにする削除')
  })

  it('デフォルトが何をするかを見出しの下に書く', async () => {
    vi.mocked(api.listConnections).mockResolvedValue([connection('a', false)])
    render(<SignedInAs role="admin"><MemoryRouter><ConnectionsPage /></MemoryRouter></SignedInAs>)
    expect(await screen.findByText(/Storageを開くと、デフォルトの接続を開きます。/)).toBeInTheDocument()
  })

  it('デフォルトを外すと isDefault: false で更新して一覧を取り直す', async () => {
    vi.mocked(api.listConnections)
      .mockResolvedValueOnce([connection('a', true)])
      .mockResolvedValueOnce([connection('a', false)])
    vi.mocked(api.updateConnection).mockResolvedValue(connection('a', false))
    render(<SignedInAs role="admin"><MemoryRouter><ConnectionsPage /></MemoryRouter></SignedInAs>)
    await chooseRowAction('a', 'デフォルトを外す')
    await waitFor(() => expect(api.updateConnection).toHaveBeenCalledWith('a', { isDefault: false }))
    await waitFor(() => expect(api.listConnections).toHaveBeenCalledTimes(2))
  })

  it('「⋯」のデフォルトにするで setDefaultConnection が呼ばれ一覧を再取得する', async () => {
    vi.mocked(api.listConnections)
      .mockResolvedValueOnce([connection('a', true), connection('b', false)])
      .mockResolvedValueOnce([connection('a', false), connection('b', true)])
    vi.mocked(api.setDefaultConnection).mockResolvedValue(undefined)
    render(<SignedInAs role="admin"><MemoryRouter><ConnectionsPage /></MemoryRouter></SignedInAs>)
    await chooseRowAction('b', 'デフォルトにする')
    await waitFor(() => expect(api.setDefaultConnection).toHaveBeenCalledWith('b'))
    expect(api.listConnections).toHaveBeenCalledTimes(2)
  })

  it('「⋯」はキーボードで開いて ↓ で項目を移り、Esc で閉じるとボタンへ戻る', async () => {
    vi.mocked(api.listConnections).mockResolvedValue([connection('a', true)])
    render(<SignedInAs role="admin"><MemoryRouter><ConnectionsPage /></MemoryRouter></SignedInAs>)
    const trigger = await screen.findByRole('button', { name: 'aの操作' })
    trigger.focus()
    fireEvent.keyDown(trigger, { key: 'ArrowDown' })
    await waitFor(() => expect(screen.getByRole('menuitem', { name: 'デフォルトを外す' })).toHaveFocus())
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'ArrowDown' })
    expect(screen.getByRole('menuitem', { name: '削除' })).toHaveFocus()
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' })
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()
  })
})
