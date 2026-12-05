import { CONNECTION_SETTINGS_FIXTURE, PRICING_FIXTURE } from '../lib/api/fixtures'
import { render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import StorageLanding from './StorageLanding'
import { api } from '../lib/api/client'
import { ALL_CAPABILITIES_ON } from '../lib/api/types'
import { SignedInAs } from '../tests/SignedInAs'
import type { BuiltInRole } from '../tests/authAsRole'

vi.mock('../lib/api/client', async importOriginal => {
  const mod = await importOriginal<typeof import('../lib/api/client')>()
  return { api: { ...mod.api, listConnections: vi.fn() } }
})

afterEach(() => vi.clearAllMocks())

const connection = (id: string, createdAt: string, isDefault = false) => ({
  id, name: id, endpoint: 'http://e', region: 'r', accessKeyIdMasked: 'x…y',
  forcePathStyle: true, listObjectsVersion: 'v2' as const,
  capabilities: ALL_CAPABILITIES_ON,
  createdAt, updatedAt: createdAt, isDefault,
  visibility: { mode: 'public' as const, allowedUsers: [] },
  ...CONNECTION_SETTINGS_FIXTURE,
  scanEnabled: true, listCacheTtlSec: 86400,
  pricing: PRICING_FIXTURE,
})

function renderLanding(role: BuiltInRole = 'admin') {
  return render(
    <SignedInAs role={role}>
      <MemoryRouter initialEntries={['/storage']}>
        <Routes>
          <Route path="/storage" element={<StorageLanding />} />
          <Route path="/storage/:connectionId/*" element={<output data-testid="dest" />} />
        </Routes>
      </MemoryRouter>
    </SignedInAs>,
  )
}

describe('StorageLanding', () => {
  it('デフォルト接続へ直行する (複数あっても選択画面を出さない)', async () => {
    vi.mocked(api.listConnections).mockResolvedValue([
      connection('older', '2026-01-01T00:00:00Z'),
      connection('newer-default', '2026-06-01T00:00:00Z', true),
    ])
    renderLanding()
    await waitFor(() => expect(screen.getByTestId('dest')).toBeInTheDocument())
    expect(screen.queryByText('接続を選択')).not.toBeInTheDocument()
  })

  it('デフォルト未設定なら created_at 最古へ', async () => {
    vi.mocked(api.listConnections).mockResolvedValue([
      connection('newer', '2026-06-01T00:00:00Z'),
      connection('oldest', '2026-01-01T00:00:00Z'),
    ])
    renderLanding()
    await waitFor(() => expect(screen.getByTestId('dest')).toBeInTheDocument())
  })

  it('0 件なら空状態にし、接続を管理できる人には接続の追加の画面へのボタンを出す', async () => {
    vi.mocked(api.listConnections).mockResolvedValue([])
    renderLanding()
    await waitFor(() => expect(screen.getByText('接続がまだありません')).toBeInTheDocument())
    expect(screen.getByRole('link', { name: '接続を追加' })).toHaveAttribute('href', '/settings/connections/new')
  })

  it.each<BuiltInRole>(['viewer', 'curator', 'operator'])('接続を管理できない %s には、接続を追加のボタンを出さず、頼む先を書く', async role => {
    vi.mocked(api.listConnections).mockResolvedValue([])
    renderLanding(role)
    await waitFor(() => expect(screen.getByText('接続がまだありません')).toBeInTheDocument())
    expect(screen.queryByRole('link', { name: '接続を追加' })).toBeNull()
    expect(screen.getByText(/接続を管理できるユーザーに追加を頼んでください。/)).toBeInTheDocument()
  })
})
