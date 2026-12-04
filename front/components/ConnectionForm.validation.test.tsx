import { CONNECTION_SETTINGS_FIXTURE, PRICING_FIXTURE } from '../lib/api/fixtures'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ConnectionForm } from './ConnectionForm'
import { ALL_CAPABILITIES_ON } from '../lib/api/types'
import type { Connection } from '../lib/api/types'

const connection: Connection = {
  id: 'c1', name: 'primary', endpoint: 'https://s3.example.com/', region: 'auto',
  accessKeyIdMasked: 'AKIA…2345', forcePathStyle: true, listObjectsVersion: 'v2',
  capabilities: ALL_CAPABILITIES_ON,
  ...CONNECTION_SETTINGS_FIXTURE,
  scanEnabled: true,
  listCacheTtlSec: 86400,
  pricing: PRICING_FIXTURE,
  createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z', isDefault: false,
  visibility: { mode: 'public', allowedUsers: [] },
}

afterEach(() => vi.restoreAllMocks())

describe('ConnectionForm の入力の誤り', () => {
  it('空のまま保存すると、誤りを各欄の下にまとめて出し、いちばん上の欄へ移る', async () => {
    const onSubmit = vi.fn()
    render(<ConnectionForm mode={{ kind: 'create', onSubmit }} onClose={() => {}} />)
    await userEvent.clear(screen.getByRole('textbox', { name: 'リージョン' }))
    await userEvent.click(screen.getByRole('button', { name: '保存' }))

    const name = screen.getByRole('textbox', { name: '名前' })
    expect(name).toHaveAttribute('aria-invalid', 'true')
    expect(name).toHaveAccessibleDescription('名前を入力してください')
    expect(screen.getByRole('textbox', { name: 'エンドポイント' })).toHaveAccessibleDescription('エンドポイントを入力してください')
    expect(screen.getByRole('textbox', { name: 'リージョン' })).toHaveAccessibleDescription('リージョンを入力してください')
    expect(screen.getByRole('textbox', { name: 'アクセスキー ID' })).toHaveAccessibleDescription('アクセスキー ID を入力してください')
    expect(screen.getByLabelText(/^シークレットアクセスキー/)).toHaveAccessibleDescription('シークレットアクセスキーを入力してください')
    expect(name).toHaveFocus()
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('必須の欄のラベルに印を付ける。編集では鍵は必須でない', () => {
    render(<ConnectionForm mode={{ kind: 'edit', current: connection, onSubmit: vi.fn() }} onClose={() => {}} />)
    expect(screen.getByRole('textbox', { name: '名前' })).toHaveAttribute('aria-required', 'true')
    expect(screen.getByRole('textbox', { name: 'アクセスキー ID' })).not.toHaveAttribute('aria-required')
  })

  it('直し始めた欄の誤りは消す', async () => {
    render(<ConnectionForm mode={{ kind: 'create', onSubmit: vi.fn() }} onClose={() => {}} />)
    await userEvent.click(screen.getByRole('button', { name: '保存' }))
    const name = screen.getByRole('textbox', { name: '名前' })
    await userEvent.type(name, 'n')
    expect(name).not.toHaveAttribute('aria-invalid')
    expect(screen.queryByText('名前を入力してください')).toBeNull()
  })

  it('スキームの無いエンドポイントは、http:// か https:// で始めるよう欄の下に出す', async () => {
    render(<ConnectionForm mode={{ kind: 'edit', current: connection, onSubmit: vi.fn() }} onClose={() => {}} />)
    const endpoint = screen.getByRole('textbox', { name: 'エンドポイント' })
    await userEvent.clear(endpoint)
    await userEvent.type(endpoint, 's3.example.com')
    await userEvent.click(screen.getByRole('button', { name: '保存' }))
    expect(endpoint).toHaveAccessibleDescription('http://またはhttps://で始まるURLを入力してください')
    expect(endpoint).toHaveFocus()
  })

  it('キャッシュの秒数を空にしても 0 にせず、欄の下に誤りを出して送らない', async () => {
    const onSubmit = vi.fn()
    render(<ConnectionForm mode={{ kind: 'edit', current: connection, onSubmit }} onClose={() => {}} />)
    const ttl = screen.getByRole('spinbutton', { name: '一覧キャッシュの保持秒数' })
    await userEvent.clear(ttl)
    expect(ttl).toHaveValue(null)
    await userEvent.click(screen.getByRole('button', { name: '保存' }))
    expect(ttl).toHaveAttribute('aria-invalid', 'true')
    expect(ttl).toHaveAccessibleDescription('1以上の整数を入力してください')
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('見積もりの数の欄は、範囲の外なら画面の言葉で欄の下に出す', async () => {
    const onSubmit = vi.fn()
    render(<ConnectionForm mode={{ kind: 'edit', current: connection, onSubmit }} onClose={() => {}} />)
    const read = screen.getByLabelText('読み出し帯域 (MB/s)')
    await userEvent.clear(read)
    await userEvent.type(read, '0')
    const instability = screen.getByLabelText('不安定さ')
    await userEvent.clear(instability)
    await userEvent.type(instability, '-1')
    await userEvent.click(screen.getByRole('button', { name: '保存' }))

    expect(read).toHaveAccessibleDescription('0より大きい数を入力するか、空欄にしてください')
    expect(instability).toHaveAccessibleDescription('0以上の数を入力するか、空欄にしてください')
    expect(onSubmit).not.toHaveBeenCalled()
  })
})
