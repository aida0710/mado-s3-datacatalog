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

describe('ConnectionsPage デフォルト切り替え', () => {
  it('デフォルト行にバッジと外すボタン、他の行にデフォルトにするボタンが出る', async () => {
    vi.mocked(api.listConnections).mockResolvedValue([connection('a', true), connection('b', false)])
    render(<SignedInAs role="admin"><MemoryRouter><ConnectionsPage /></MemoryRouter></SignedInAs>)
    await waitFor(() => expect(screen.getByText('デフォルト')).toBeInTheDocument())
    expect(screen.getAllByText('デフォルトにする')).toHaveLength(1)
    expect(screen.getAllByText('デフォルトを外す')).toHaveLength(1)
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
    fireEvent.click(await screen.findByText('デフォルトを外す'))
    await waitFor(() => expect(api.updateConnection).toHaveBeenCalledWith('a', { isDefault: false }))
    await waitFor(() => expect(screen.getByText('デフォルトにする')).toBeInTheDocument())
  })

  it('ボタンで setDefaultConnection が呼ばれ一覧を再取得する', async () => {
    vi.mocked(api.listConnections)
      .mockResolvedValueOnce([connection('a', true), connection('b', false)])
      .mockResolvedValueOnce([connection('a', false), connection('b', true)])
    vi.mocked(api.setDefaultConnection).mockResolvedValue(undefined)
    render(<SignedInAs role="admin"><MemoryRouter><ConnectionsPage /></MemoryRouter></SignedInAs>)
    await waitFor(() => expect(screen.getByText('デフォルトにする')).toBeInTheDocument())
    fireEvent.click(screen.getByText('デフォルトにする'))
    await waitFor(() => expect(api.setDefaultConnection).toHaveBeenCalledWith('b'))
    expect(api.listConnections).toHaveBeenCalledTimes(2)
  })
})
