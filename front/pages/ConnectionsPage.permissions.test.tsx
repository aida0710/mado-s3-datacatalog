import { CONNECTION_SETTINGS_FIXTURE, PRICING_FIXTURE } from '../lib/api/fixtures'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest'
import ConnectionsPage from './ConnectionsPage'
import { api } from '../lib/api/client'
import { ALL_CAPABILITIES_ON, type Connection } from '../lib/api/types'
import { AuthContext } from '../lib/auth-context'
import { SignedInAs } from '../tests/SignedInAs'
import { authAsRole, type BuiltInRole } from '../tests/authAsRole'

vi.mock('../lib/api/client', async importOriginal => {
  const mod = await importOriginal<typeof import('../lib/api/client')>()
  return { api: { ...mod.api, listConnections: vi.fn() } }
})

afterEach(() => vi.clearAllMocks())

// 広い画面の形 (操作のボタンが行に並ぶ) で描く。
let matchMedia: MockInstance<typeof window.matchMedia>
beforeEach(() => {
  matchMedia = vi.spyOn(window, 'matchMedia').mockImplementation(query => ({
    matches: false, media: query, onchange: null,
    addListener: () => {}, removeListener: () => {},
    addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false,
  }))
})
afterEach(() => matchMedia.mockRestore())

// 管理者が受け取る接続。管理できないユーザーには、API が許可したユーザーの一覧とアクセスキーの伏せ字を返さない。
const whitelisted: Connection = {
  id: 'example', name: 'example-storage', endpoint: 'https://s3.example.com', region: 'auto',
  accessKeyIdMasked: 'AKIA…TEST', forcePathStyle: false, listObjectsVersion: 'v2',
  capabilities: ALL_CAPABILITIES_ON, ...CONNECTION_SETTINGS_FIXTURE, scanEnabled: true, listCacheTtlSec: 86400,
  pricing: PRICING_FIXTURE, isDefault: false,
  visibility: { mode: 'whitelist', allowedUsers: [] },
  createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z',
}

function renderAs(role: BuiltInRole) {
  vi.mocked(api.listConnections).mockResolvedValue([role === 'admin' ? whitelisted : { ...whitelisted, accessKeyIdMasked: null }])
  render(<SignedInAs role={role}><MemoryRouter><ConnectionsPage /></MemoryRouter></SignedInAs>)
}

describe('ConnectionsPage の権限', () => {
  it.each<BuiltInRole>(['viewer', 'curator', 'operator'])('接続を管理できない %s には、一覧を見せるだけで変える操作を出さない', async role => {
    renderAs(role)

    const row = (await screen.findByText('example-storage')).closest('tr') as HTMLElement
    expect(screen.getByRole('heading', { name: 'オブジェクトストレージの接続先' })).toBeInTheDocument()
    expect(screen.getByText('表示のみです。変更には「Connections: 管理」の権限が必要です。')).toBeInTheDocument()
    expect(within(row).getByRole('link', { name: '開く' })).toBeInTheDocument()
    expect(within(row).queryByRole('link', { name: '編集' })).not.toBeInTheDocument()
    expect(within(row).queryByRole('button', { name: /デフォルト|削除|の操作/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /追加/ })).not.toBeInTheDocument()
    expect(screen.queryByLabelText('接続をインポート')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /エクスポート/ })).not.toBeInTheDocument()
  })

  it('接続を管理できないユーザーには、届かないホワイトリストの人数とアクセスキーを出さない', async () => {
    renderAs('viewer')

    const row = (await screen.findByText('example-storage')).closest('tr') as HTMLElement
    expect(within(row).getByText('ホワイトリスト')).toBeInTheDocument()
    expect(within(row).queryByText(/人/)).not.toBeInTheDocument()
    expect(within(row).queryByText('AKIA…TEST')).not.toBeInTheDocument()
  })

  it('管理者には、追加・取り込み・書き出し・編集・デフォルト・削除を出す', async () => {
    renderAs('admin')

    const row = (await screen.findByText('example-storage')).closest('tr') as HTMLElement
    expect(screen.getByRole('heading', { name: 'オブジェクトストレージ接続先の管理' })).toBeInTheDocument()
    expect(within(row).getByRole('link', { name: '編集' })).toBeInTheDocument()
    fireEvent.click(within(row).getByRole('button', { name: 'example-storageの操作' }))
    expect(screen.getAllByRole('menuitem').map(item => item.textContent)).toEqual(['デフォルトにする', '削除'])
    expect(screen.getByRole('menuitem', { name: '削除' })).toHaveClass('danger')
    expect(within(row).getByText('キー: AKIA…TEST')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /追加/ })).toBeInTheDocument()
    expect(screen.getByLabelText('接続をインポート')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /エクスポート/ })).toBeInTheDocument()
  })

  it('削除だけを許されたユーザーには、編集とデフォルトの切り替えを出さず「⋯」に削除だけを出す', async () => {
    const viewer = authAsRole('viewer')
    const deleteOnly = { ...viewer, user: viewer.user && { ...viewer.user, permissions: ['storage:read', 'connections:delete'] } }
    vi.mocked(api.listConnections).mockResolvedValue([{ ...whitelisted, accessKeyIdMasked: null }])
    render(<AuthContext.Provider value={deleteOnly}><MemoryRouter><ConnectionsPage /></MemoryRouter></AuthContext.Provider>)

    const row = (await screen.findByText('example-storage')).closest('tr') as HTMLElement
    expect(within(row).queryByRole('link', { name: '編集' })).not.toBeInTheDocument()
    fireEvent.click(within(row).getByRole('button', { name: 'example-storageの操作' }))
    expect(screen.getAllByRole('menuitem').map(item => item.textContent)).toEqual(['削除'])
  })
})
