import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { api } from '../lib/api/client'
import StoragePage from './StoragePage'

afterEach(() => vi.restoreAllMocks())

describe('StoragePage', () => {
  it('一覧に無い接続の URL では、見る権限が無い場合もあると書き、Storageのトップへのボタンを出す', async () => {
    vi.spyOn(api, 'listConnections').mockResolvedValue([])
    render(<MemoryRouter><StoragePage connectionId="no-such-connection" /></MemoryRouter>)

    expect(await screen.findByRole('heading', { name: '接続が無いか、見る権限がありません: no-such-connection' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Storageのトップへ' })).toHaveAttribute('href', '/storage')
  })
})
