import { CONNECTION_SETTINGS_FIXTURE, PRICING_FIXTURE } from '../lib/api/fixtures'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ConnectionForm } from './ConnectionForm'
import { api } from '../lib/api/client'
import { ALL_CAPABILITIES_ON } from '../lib/api/types'
import type { Connection } from '../lib/api/types'

const connection: Connection = {
  id: 'c1', name: 'primary', endpoint: 'https://s3.example.com', region: 'auto',
  accessKeyIdMasked: 'AKIA…2345', forcePathStyle: true, listObjectsVersion: 'v2',
  capabilities: ALL_CAPABILITIES_ON,
  ...CONNECTION_SETTINGS_FIXTURE,
  scanEnabled: true,
  listCacheTtlSec: 86400,
  pricing: PRICING_FIXTURE,
  createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z', isDefault: false,
  visibility: { mode: 'public', allowedUsers: [] },
}

const AUTH_FAILED = {
  ok: false as const,
  reason: 'auth_failed' as const,
  message: 'the storage rejected the access key (HTTP 403 InvalidAccessKeyId); check the access key ID and the secret access key',
}

async function fillNewConnection() {
  await userEvent.type(screen.getByRole('textbox', { name: '名前' }), 'new')
  await userEvent.type(screen.getByRole('textbox', { name: 'エンドポイント' }), 'https://s3.example.com')
  await userEvent.type(screen.getByRole('textbox', { name: 'アクセスキー ID' }), 'AKIAEXAMPLE12345')
  await userEvent.type(screen.getByLabelText(/^シークレットアクセスキー/), 'secret-value')
}

afterEach(() => vi.restoreAllMocks())

describe('ConnectionForm の接続の確認', () => {
  it('接続を確認を押すと、入れた値で確かめて見えたバケットの数を出す', async () => {
    const check = vi.spyOn(api, 'checkConnection').mockResolvedValue({ ok: true, bucketCount: 3 })
    render(<ConnectionForm mode={{ kind: 'create', onSubmit: vi.fn() }} onClose={() => {}} />)
    await fillNewConnection()
    await userEvent.click(screen.getByRole('button', { name: '接続を確認' }))

    expect(await screen.findByText('接続できました。バケットが3件見えます。')).toBeInTheDocument()
    expect(check).toHaveBeenCalledWith({
      endpoint: 'https://s3.example.com', region: 'auto',
      accessKeyId: 'AKIAEXAMPLE12345', secretAccessKey: 'secret-value', forcePathStyle: true,
    })
  })

  it('つながらなければ、API が返した理由の文をそのまま出す', async () => {
    vi.spyOn(api, 'checkConnection').mockResolvedValue(AUTH_FAILED)
    render(<ConnectionForm mode={{ kind: 'create', onSubmit: vi.fn() }} onClose={() => {}} />)
    await fillNewConnection()
    await userEvent.click(screen.getByRole('button', { name: '接続を確認' }))

    expect(await screen.findByText('接続できませんでした。')).toBeInTheDocument()
    expect(screen.getByText(AUTH_FAILED.message)).toBeInTheDocument()
  })

  it('値を直したら、前の結果は出さない', async () => {
    vi.spyOn(api, 'checkConnection').mockResolvedValue(AUTH_FAILED)
    render(<ConnectionForm mode={{ kind: 'create', onSubmit: vi.fn() }} onClose={() => {}} />)
    await fillNewConnection()
    await userEvent.click(screen.getByRole('button', { name: '接続を確認' }))
    await screen.findByText('接続できませんでした。')

    await userEvent.type(screen.getByLabelText(/^シークレットアクセスキー/), '2')
    expect(screen.queryByText('接続できませんでした。')).toBeNull()
  })

  it('確認の前に、エンドポイントと鍵の欄の誤りを出す', async () => {
    const check = vi.spyOn(api, 'checkConnection')
    render(<ConnectionForm mode={{ kind: 'create', onSubmit: vi.fn() }} onClose={() => {}} />)
    await userEvent.click(screen.getByRole('button', { name: '接続を確認' }))

    expect(screen.getByRole('textbox', { name: 'エンドポイント' })).toHaveFocus()
    expect(screen.getByRole('textbox', { name: '名前' })).not.toHaveAttribute('aria-invalid')
    expect(check).not.toHaveBeenCalled()
  })

  it('保存の前の確認でつながらなければ保存せず、このまま保存を選べる', async () => {
    vi.spyOn(api, 'checkConnection').mockResolvedValue(AUTH_FAILED)
    const onSubmit = vi.fn().mockResolvedValue(undefined)
    render(<ConnectionForm mode={{ kind: 'create', onSubmit }} onClose={() => {}} />)
    await fillNewConnection()
    await userEvent.click(screen.getByRole('button', { name: '保存' }))

    expect(await screen.findByText(/保存の前に接続を確かめましたが、つながりませんでした。/)).toBeInTheDocument()
    expect(onSubmit).not.toHaveBeenCalled()

    await userEvent.click(screen.getByRole('button', { name: 'このまま保存' }))
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1))
  })

  it('編集でつなぎ方を変えなければ、保存の前に確かめない', async () => {
    const check = vi.spyOn(api, 'checkConnection')
    const onSubmit = vi.fn().mockResolvedValue(undefined)
    render(<ConnectionForm mode={{ kind: 'edit', current: connection, onSubmit }} onClose={() => {}} />)
    await userEvent.type(screen.getByRole('textbox', { name: '名前' }), '-renamed')
    await userEvent.click(screen.getByRole('button', { name: '保存' }))

    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith({ name: 'primary-renamed' }))
    expect(check).not.toHaveBeenCalled()
  })

  it('編集で鍵を空のまま確かめると、保存してある鍵で確かめる', async () => {
    const check = vi.spyOn(api, 'checkConnection').mockResolvedValue({ ok: true, bucketCount: 0 })
    render(<ConnectionForm mode={{ kind: 'edit', current: connection, onSubmit: vi.fn() }} onClose={() => {}} />)
    await userEvent.click(screen.getByRole('button', { name: '接続を確認' }))

    await waitFor(() => expect(check).toHaveBeenCalledWith({
      connectionId: 'c1', endpoint: 'https://s3.example.com', region: 'auto', forcePathStyle: true,
    }))
  })
})
