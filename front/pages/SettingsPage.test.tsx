import { CONNECTION_SETTINGS_FIXTURE, PRICING_FIXTURE } from '../lib/api/fixtures'
import { render, screen } from '@testing-library/react'
import { createMemoryRouter, MemoryRouter, Route, RouterProvider, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AuthContext } from '../lib/auth-context'
import { api } from '../lib/api/client'
import { tagSettingsClient } from '../lib/api/tag-settings-client'
import { ALL_CAPABILITIES_ON } from '../lib/api/types'
import SettingsPage from './SettingsPage'
import { SignedInAs } from '../tests/SignedInAs'
import { authAsRole, type BuiltInRole } from '../tests/authAsRole'

afterEach(() => vi.restoreAllMocks())

/** 接続の編集の画面は、離れる前の確認に useBlocker を使うので data router の中で開く。 */
function renderInDataRouter(path: string, role: BuiltInRole = 'admin') {
  const router = createMemoryRouter([{ path: '/settings/*', element: <SettingsPage /> }], { initialEntries: [path] })
  render(<SignedInAs role={role}><RouterProvider router={router} /></SignedInAs>)
  return router
}

describe('SettingsPage', () => {
  const auth = authAsRole('admin')

  it('設定領域を専用ページのナビゲーションに分ける', () => {
    render(
      <AuthContext.Provider value={auth}>
        <MemoryRouter initialEntries={['/settings/account']}>
          <Routes><Route path="/settings/*" element={<SettingsPage />} /></Routes>
        </MemoryRouter>
      </AuthContext.Provider>,
    )

    const nav = screen.getByRole('navigation', { name: 'Settings' })
    expect(nav).toHaveTextContent('Account')
    expect(nav).toHaveTextContent('Connections')
    expect(nav).toHaveTextContent('Features')
    expect(nav).toHaveTextContent('Access')
    expect(nav).toHaveTextContent('About')
    expect(screen.getByLabelText('署名名')).toBeInTheDocument()
  })

  it('未知の設定URLを開くと接続一覧へ転送せず見つからない旨を表示する', () => {
    const listConnections = vi.spyOn(api, 'listConnections')
    render(
      <AuthContext.Provider value={auth}>
        <MemoryRouter initialEntries={['/settings/unknown']}>
          <Routes><Route path="/settings/*" element={<SettingsPage />} /></Routes>
        </MemoryRouter>
      </AuthContext.Provider>,
    )
    expect(screen.getByRole('heading', { name: 'ページが見つかりません' })).toBeInTheDocument()
    expect(listConnections).not.toHaveBeenCalled()
  })

  it('接続追加はモーダルではなく専用ページに表示する', () => {
    renderInDataRouter('/settings/connections/new')

    expect(screen.getByRole('heading', { name: '接続を追加' })).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByText('基本情報')).toBeInTheDocument()
    expect(screen.getByText('認証情報')).toBeInTheDocument()
  })

  it('接続IDのURLから編集ページを開ける', async () => {
    vi.spyOn(api, 'listConnections').mockResolvedValue([{
      id: 'connection-1', name: 'production', endpoint: 'https://s3.example.com', region: 'auto',
      accessKeyIdMasked: 'AKIA…TEST', forcePathStyle: true, listObjectsVersion: 'v2',
      capabilities: ALL_CAPABILITIES_ON, ...CONNECTION_SETTINGS_FIXTURE, scanEnabled: true, listCacheTtlSec: 86400,
      pricing: PRICING_FIXTURE, isDefault: true,
      visibility: { mode: 'public', allowedUsers: [] },
      createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z',
    }])
    renderInDataRouter('/settings/connections/connection-1')

    expect(await screen.findByRole('heading', { name: '接続を編集' })).toBeInTheDocument()
    expect(screen.getByDisplayValue('production')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('接続を管理できるユーザーが Settings を開くと Connections を出す', async () => {
    vi.spyOn(api, 'listConnections').mockResolvedValue([])
    const router = renderInDataRouter('/settings')

    await screen.findByRole('heading', { name: 'オブジェクトストレージ接続先の管理' })
    expect(router.state.location.pathname).toBe('/settings/connections')
  })

  it.each<BuiltInRole>(['viewer', 'curator', 'operator'])('接続を管理できない %s が Settings を開くと Account を出す', role => {
    const listConnections = vi.spyOn(api, 'listConnections').mockResolvedValue([])
    const router = renderInDataRouter('/settings', role)

    expect(router.state.location.pathname).toBe('/settings/account')
    expect(screen.getByLabelText('署名名')).toBeInTheDocument()
    expect(listConnections).not.toHaveBeenCalled()
  })

  it('Access の項目を開けないユーザーには、ナビゲーションに Access を出さない', () => {
    renderInDataRouter('/settings/account', 'curator')

    const nav = screen.getByRole('navigation', { name: 'Settings' })
    expect(nav).toHaveTextContent('Connections')
    expect(nav).not.toHaveTextContent('Access')
  })

  it('Features では「タグを表示する」をタグの管理より上に出す (タグが多くても切り替えに届く)', async () => {
    vi.spyOn(api, 'settings').mockResolvedValue({})
    vi.spyOn(tagSettingsClient, 'tagsWithUsage').mockResolvedValue([])
    renderInDataRouter('/settings/features')

    const toggle = await screen.findByRole('checkbox', { name: 'タグを表示する' })
    const tagsHeading = await screen.findByRole('heading', { name: 'タグの管理' })
    expect(toggle.compareDocumentPosition(tagsHeading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })
})
