import { createEvent, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { INTERNAL_API_PERMISSIONS } from '../../api/shared/access-token-permissions'
import { CONNECTION_SETTINGS_FIXTURE, PRICING_FIXTURE } from '../lib/api/fixtures'
import { ALL_CAPABILITIES_ON, type Connection } from '../lib/api/types'
import type { AccessToken } from '../types/accessTokens'
import AccessTokensPage from './AccessTokensPage'

afterEach(() => vi.restoreAllMocks())

const token: AccessToken = {
  id: '480ad940-80a2-4a50-8f6e-e0e119ac52a8', name: 'ML Tracking', description: '',
  tokenPrefix: 'mado_dc_fixture', scopes: ['metrics:read'],
  permissions: ['tags:delete', 'capacity:read', 'tags:read', 'service_accounts:read', 'readmes:read'], connections: ['research', 'removed-id'],
  status: 'active', createdAt: '2026-10-15T00:00:00.000Z', expiresAt: null,
  regeneratedAt: null, lastUsedAt: null, revision: 1,
}

function connection(id: string, name: string): Connection {
  return {
    id, name, endpoint: 'https://s3.example.com', region: 'auto', accessKeyIdMasked: '***', forcePathStyle: true,
    listObjectsVersion: 'v2', capabilities: ALL_CAPABILITIES_ON, ...CONNECTION_SETTINGS_FIXTURE, scanEnabled: true,
    listCacheTtlSec: 86400, pricing: PRICING_FIXTURE, isDefault: false, visibility: { mode: 'public', allowedUsers: [] },
    createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z',
  }
}
const connections = [connection('research', 'Research storage'), connection('archive', 'Archive storage')]

function response(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

/** 接続の一覧はいつも同じものを返し、トークンの要求は handler に任せる fetch。 */
function mockRequests(handler: (url: string, init: RequestInit | undefined) => Response) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) =>
    String(url).endsWith('/connections') ? response(connections) : handler(String(url), init))
}

async function openActions(name: string) {
  await userEvent.click(within(await screen.findByRole('article', { name })).getByLabelText(`${name}の操作`))
}

describe('Access Tokens の一覧と操作の結果', () => {
  it('権限は作成ダイアログと同じ機能の順に機能ごとにまとめ、接続は名前で出す', async () => {
    mockRequests(() => response({ tokens: [token, { ...token, id: 'b1f0c2d3-0000-4000-8000-000000000002', name: 'Admin automation', permissions: INTERNAL_API_PERMISSIONS, connections: ['*'] }] }))
    render(<AccessTokensPage />)
    const row = await screen.findByRole('article', { name: 'ML Tracking' })
    const chips = [...row.querySelectorAll('.chip')].map(chip => chip.textContent)
    expect(chips).toEqual(['README: 読み取り', 'Tags: 読み取り・削除', 'Capacity: 読み取り', 'Access Tokens: 読み取り'])
    expect(await within(row).findByText('許可する接続: Research storage, removed-id（見つかりません）')).toBeInTheDocument()

    const admin = screen.getByRole('article', { name: 'Admin automation' })
    expect([...admin.querySelectorAll('.chip')].map(chip => chip.textContent)).toEqual(['全権限'])
  })

  it('接続の検索で絞り込んでも、選んだ接続は隠さず、選択中の札から外せる', async () => {
    const user = userEvent.setup()
    mockRequests(() => response({ tokens: [] }))
    render(<AccessTokensPage />)
    await user.click(await screen.findByRole('button', { name: 'アクセストークンを作成' }))
    const dialog = screen.getByRole('dialog')
    await user.click(within(within(dialog).getByRole('group', { name: 'Storage' })).getByRole('checkbox', { name: '読み取り' }))
    const list = within(dialog).getByRole('group', { name: '接続一覧' })
    await user.click(await within(list).findByRole('checkbox', { name: /Research storage/ }))
    await user.type(within(dialog).getByRole('searchbox', { name: '接続を検索' }), 'archive')

    expect(within(list).getByRole('checkbox', { name: /Research storage/ })).toBeChecked()
    expect(within(list).getByRole('checkbox', { name: /Archive storage/ })).not.toBeChecked()
    const selected = within(dialog).getByRole('group', { name: '選択中' })
    // キーボードで札を外すと、押した札が消えてもフォーカスは body に落とさず、すぐ後ろの検索欄へ移す。
    within(selected).getByRole('button', { name: 'Research storageの選択を外す' }).focus()
    await user.keyboard('{Enter}')
    expect(within(dialog).queryByRole('group', { name: '選択中' })).not.toBeInTheDocument()
    expect(within(dialog).getByRole('searchbox', { name: '接続を検索' })).toHaveFocus()
    expect(within(list).queryByRole('checkbox', { name: /Research storage/ })).not.toBeInTheDocument()
  })

  it('入力を変えると前の誤りを消し、入力したあとに閉じるときは破棄してよいか確かめる', async () => {
    const user = userEvent.setup()
    mockRequests(() => response({ tokens: [] }))
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    render(<AccessTokensPage />)
    await user.click(await screen.findByRole('button', { name: 'アクセストークンを作成' }))
    const dialog = screen.getByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'キャンセル' }))
    expect(confirm).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    // 期間の 0 は送る前に止まる。その誤りは、カレンダーに切り替えたら今の入力と合わないので消す。
    await user.click(screen.getByRole('button', { name: 'アクセストークンを作成' }))
    const reopened = screen.getByRole('dialog')
    await user.type(within(reopened).getByRole('textbox', { name: '名前' }), 'Draft')
    await user.click(within(within(reopened).getByRole('group', { name: 'Capacity' })).getByRole('checkbox', { name: '読み取り' }))
    await user.click(within(reopened).getByRole('checkbox', { name: 'すべての接続を許可' }))
    await user.selectOptions(within(reopened).getByRole('combobox', { name: '有効期限' }), 'custom')
    await user.clear(within(reopened).getByLabelText('有効期間'))
    await user.type(within(reopened).getByLabelText('有効期間'), '0')
    await user.click(within(reopened).getByRole('button', { name: '発行する' }))
    expect(within(reopened).getByRole('alert')).toHaveTextContent('有効期間は0より大きい数値で指定してください。')
    await user.selectOptions(within(reopened).getByRole('combobox', { name: '有効期限' }), 'calendar')
    expect(within(reopened).queryByRole('alert')).not.toBeInTheDocument()

    // jsdom は Esc で <dialog> の cancel を出さないので、ブラウザが出すのと同じ cancel を送る。
    fireEvent(reopened, new Event('cancel', { cancelable: true }))
    expect(confirm).toHaveBeenCalledWith('入力した内容を破棄して閉じますか？')
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    confirm.mockReturnValue(true)
    await user.click(within(reopened).getByRole('button', { name: 'キャンセル' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('日時の欄で Esc を押すと、close request にさせずに1回だけ確かめ、断れば開いたままにする', async () => {
    const user = userEvent.setup()
    mockRequests(() => response({ tokens: [] }))
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    render(<AccessTokensPage />)
    await user.click(await screen.findByRole('button', { name: 'アクセストークンを作成' }))
    const dialog = screen.getByRole('dialog')
    await user.selectOptions(within(dialog).getByRole('combobox', { name: '有効期限' }), 'calendar')

    // keydown を止めないと、Chromium は止められない2回目の cancel を送り、ネイティブの dialog だけが閉じる。
    const escape = createEvent.keyDown(within(dialog).getByLabelText('有効期限の日時'), { key: 'Escape' })
    fireEvent(within(dialog).getByLabelText('有効期限の日時'), escape)
    expect(escape.defaultPrevented).toBe(true)
    expect(confirm).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('ブラウザがダイアログを閉じたら画面でも閉じ、もう一度作成を押すと開き直せる', async () => {
    const user = userEvent.setup()
    mockRequests(() => response({ tokens: [] }))
    render(<AccessTokensPage />)
    await user.click(await screen.findByRole('button', { name: 'アクセストークンを作成' }))
    // ブラウザが閉じたときと同じく、open を外してから close を送る (jsdom の close() は知らせを送らない)。
    const dialog = screen.getByRole<HTMLDialogElement>('dialog')
    dialog.close()
    fireEvent(dialog, new Event('close'))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'アクセストークンを作成' }))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('無効にしたら知らせて元に戻せるようにし、削除したら知らせる', async () => {
    const user = userEvent.setup()
    let current: AccessToken | null = { ...token, permissions: ['capacity:read'], connections: ['*'] }
    const fetchMock = mockRequests((_url, init) => {
      if (!init?.method || init.method === 'GET') return response({ tokens: current ? [current] : [] })
      const saved = current!
      if (init.method === 'PATCH') current = { ...saved, ...JSON.parse(String(init.body)), revision: saved.revision + 1 }
      if (init.method === 'DELETE') current = null
      return response({ accessToken: current ?? saved })
    })
    render(<AccessTokensPage />)
    await openActions('ML Tracking')
    await user.click(screen.getByRole('button', { name: '無効にする' }))
    const notice = await screen.findByRole('status')
    expect(notice).toHaveTextContent('「ML Tracking」を無効にしました。このトークンを使う連携はすぐに失敗します。')

    await user.click(within(notice).getByRole('button', { name: '元に戻す' }))
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('「ML Tracking」を有効にしました。'))
    const [, undo] = fetchMock.mock.calls.filter(([, init]) => init?.method === 'PATCH')
    expect(JSON.parse(String(undo?.[1]?.body))).toEqual({ status: 'active', expectedRevision: 2 })

    await openActions('ML Tracking')
    await user.click(screen.getByRole('button', { name: '削除' }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: '削除' }))
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('「ML Tracking」を削除しました。'))
  })
})
