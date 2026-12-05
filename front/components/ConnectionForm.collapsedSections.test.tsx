import { CONNECTION_SETTINGS_FIXTURE, PRICING_FIXTURE } from '../lib/api/fixtures'
import { render, screen, within } from '@testing-library/react'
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

/** 見出しの名前で、畳んだ節 (<details>) を引く。 */
const section = (title: string) => {
  const heading = screen.getByRole('heading', { name: title })
  return heading.closest('details') as HTMLDetailsElement
}

describe('ConnectionForm のふだん触らない節', () => {
  it('この接続の動作と転送の見積もりは閉じて出し、見出しの下に今の設定を一行で出す', () => {
    render(<ConnectionForm mode={{ kind: 'edit', current: connection, onSubmit: vi.fn() }} onClose={() => {}} />)

    const behavior = section('この接続の動作')
    const pricing = section('転送の見積もり')
    expect(behavior.open).toBe(false)
    expect(pricing.open).toBe(false)
    expect(within(behavior).getByText('配下の走査: 許可（1回1,000件） · 容量の集計: 許可 · 定期計測: オフ · 一覧キャッシュ: 86,400秒'))
      .toBeInTheDocument()
    expect(within(pricing).getByText('プロバイダ: 自動判定（社内 / その他（費用なし）） · 帯域・不安定さ・容量: 指定あり · 単価: カタログに従う'))
      .toBeInTheDocument()
  })

  it('新しい接続の見積もりの要約は、エンドポイントからの自動判定とプロバイダの既定を出す', () => {
    render(<ConnectionForm mode={{ kind: 'create', onSubmit: vi.fn() }} onClose={() => {}} />)

    expect(within(section('転送の見積もり'))
      .getByText('プロバイダ: 自動判定（エンドポイントから） · 帯域・不安定さ・容量: プロバイダの既定 · 単価: カタログに従う'))
      .toBeInTheDocument()
  })

  it('節を開くボタンの名前は見出しで、要約は説明として読み上げる。欄のまとまりの名前も見出しにする', () => {
    render(<ConnectionForm mode={{ kind: 'edit', current: connection, onSubmit: vi.fn() }} onClose={() => {}} />)

    const behavior = section('この接続の動作')
    const summary = behavior.querySelector('summary') as HTMLElement
    expect(summary).toHaveAccessibleName('この接続の動作')
    expect(summary).toHaveAccessibleDescription(/^配下の走査: 許可/)
    expect(within(behavior).getByRole('group', { name: 'この接続の動作' })).toBeInTheDocument()
    expect(within(section('転送の見積もり')).getByRole('group', { name: '転送の見積もり' })).toBeInTheDocument()
  })

  it('変えた値は、保存する前から要約に出る', async () => {
    render(<ConnectionForm mode={{ kind: 'edit', current: connection, onSubmit: vi.fn() }} onClose={() => {}} />)
    const behavior = section('この接続の動作')
    behavior.open = true

    await userEvent.click(within(behavior).getByRole('checkbox', { name: '全バケットの容量を定期計測する' }))
    await userEvent.selectOptions(within(behavior).getByRole('combobox', { name: '容量の計測周期' }), '6時間')

    expect(within(behavior).getByText(/定期計測: 6時間ごと/)).toBeInTheDocument()
  })

  it('一覧キャッシュの秒数は桁区切りで出し、数字だけでない入力の途中は入れたとおりに出す', async () => {
    render(<ConnectionForm mode={{ kind: 'edit', current: connection, onSubmit: vi.fn() }} onClose={() => {}} />)
    const behavior = section('この接続の動作')
    behavior.open = true
    const ttl = within(behavior).getByRole('spinbutton', { name: '一覧キャッシュの保持秒数' })

    await userEvent.clear(ttl)
    await userEvent.type(ttl, '1234567')
    expect(within(behavior).getByText(/一覧キャッシュ: 1,234,567秒$/)).toBeInTheDocument()

    await userEvent.clear(ttl)
    await userEvent.type(ttl, '1.5')
    expect(within(behavior).getByText(/一覧キャッシュ: 1\.5秒$/)).toBeInTheDocument()
  })

  it('閉じた節の中の欄に誤りがあると、節を開いてからその欄へ移る', async () => {
    const onSubmit = vi.fn()
    render(<ConnectionForm mode={{ kind: 'edit', current: connection, onSubmit }} onClose={() => {}} />)
    const behavior = section('この接続の動作')
    behavior.open = true
    const ttl = within(behavior).getByRole('spinbutton', { name: '一覧キャッシュの保持秒数' })
    await userEvent.clear(ttl)
    // 消したあとで節を閉じ、誤りの欄が見えないまま保存する。
    behavior.open = false
    await userEvent.click(screen.getByRole('button', { name: '保存' }))

    expect(behavior.open).toBe(true)
    expect(ttl).toHaveFocus()
    expect(ttl).toHaveAccessibleDescription('1以上の整数を入力してください')
    expect(onSubmit).not.toHaveBeenCalled()
  })
})
