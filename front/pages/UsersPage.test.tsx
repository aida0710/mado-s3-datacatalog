import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AuthContext, type AuthContextValue } from '../lib/auth-context'
import UsersPage from './UsersPage'

afterEach(() => vi.restoreAllMocks())

const ADMIN_ID = '0a5d2e9f-4b1c-4d7e-8f6a-2b3c4d5e6f70'
const AIDA_ID = '1b6e3f0a-5c2d-4e8f-9a7b-3c4d5e6f7a81'
const SSO_USER_ID = '3d8a5b2c-7e4f-4a0b-9c9d-5e6f7a8b9ca3'

const auth: AuthContextValue = {
  user: {
    id: ADMIN_ID, username: 'admin', email: null, displayName: 'Admin', signatureName: 'Admin',
    roles: ['admin'], permissions: ['users:manage', 'service_accounts:manage', 'audit:read'],
    mustChangePassword: false, authMethods: ['local'],
  },
  logout: async () => {},
  reload: async () => {},
}

type ManagedUserFixture = { id: string; username: string; email: string | null; displayName: string; status: 'active' | 'disabled'; roles: string[]; authMethods: Array<'local' | 'sso'> }

const admin: ManagedUserFixture = {
  id: ADMIN_ID, username: 'admin', email: null, displayName: 'Admin', status: 'active', roles: ['admin'], authMethods: ['local'],
}
const aida: ManagedUserFixture = {
  id: AIDA_ID, username: 'aida', email: 'aida@example.jp', displayName: '相田', status: 'disabled', roles: ['viewer'], authMethods: ['local'],
}
const ssoUser: ManagedUserFixture = {
  id: SSO_USER_ID, username: 'sso-user', email: 'sso@example.jp', displayName: 'SSO User', status: 'active', roles: ['curator'], authMethods: ['sso'],
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function fullUser(user: ManagedUserFixture) {
  return { signatureName: user.displayName, permissions: [], mustChangePassword: false, ...user }
}

/** GET は一覧、変更の要求は handle の応答（無ければ変えたユーザー）を返す fetch。 */
function mockUsersApi(users: ManagedUserFixture[], handle?: (url: string, init: RequestInit) => Response | undefined) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input)
    if (!init?.method || init.method === 'GET') return json({ users: users.map(fullUser), ssoRoleMapping: {} })
    const handled = handle?.(url, init)
    if (handled) return handled
    const user = users.find(candidate => url.includes(candidate.id)) ?? admin
    return json({ user: fullUser(user) })
  })
}

function renderUsersPage() {
  return render(
    <AuthContext.Provider value={auth}>
      <MemoryRouter><UsersPage /></MemoryRouter>
    </AuthContext.Provider>,
  )
}

async function openRow(name: string) {
  await userEvent.click(await screen.findByText(name))
  return screen.getByRole('form', { name: `${name}を編集` })
}

function requestBody(fetchMock: ReturnType<typeof mockUsersApi>, url: string, method: string) {
  const call = fetchMock.mock.calls.find(([input, init]) => String(input) === url && init?.method === method)
  return call ? JSON.parse(String(call[1]!.body)) : undefined
}

describe('UsersPage', () => {
  it('ユーザーIDの欄は使える文字を常に出し、決まりに合わないIDはブラウザが送る前に止める', async () => {
    mockUsersApi([admin])
    renderUsersPage()
    const createForm = await screen.findByRole('form', { name: 'ユーザーを追加' })
    const username = within(createForm).getByLabelText('ユーザーID（ログインID）')
    expect(username).toHaveAccessibleDescription('半角英数字で始め、英数字と _ . - で64文字まで入力できます。')
    // ブラウザは pattern 属性を v フラグで読む。読めない正規表現だと検証ごと無視される。
    const pattern = new RegExp(`^(?:${username.getAttribute('pattern')})$`, 'v')
    expect(pattern.test('good.id-01_a')).toBe(true)
    expect(pattern.test('access bad id!')).toBe(false)
    expect(pattern.test('-starts-with-dash')).toBe(false)
  })

  it('作成に失敗すると、理由を押したフォームの中に出す', async () => {
    const fetchMock = mockUsersApi([admin], url => url.endsWith('/users')
      ? json({ error: 'username or email already exists', code: 'already_exists' }, 409) : undefined)
    renderUsersPage()
    const createForm = await screen.findByRole('form', { name: 'ユーザーを追加' })
    await userEvent.type(within(createForm).getByLabelText('表示名'), 'Duplicate')
    await userEvent.type(within(createForm).getByLabelText('ユーザーID（ログインID）'), 'admin')
    await userEvent.type(within(createForm).getByLabelText('初回パスワード（12文字以上）'), 'initial-password-123')
    await userEvent.click(within(createForm).getByRole('button', { name: '作成' }))

    const alert = await within(createForm).findByRole('alert')
    expect(alert).toHaveTextContent('username or email already exists')
    expect(alert).toHaveFocus()
    expect(screen.getAllByRole('alert')).toHaveLength(1)
    expect(fetchMock).toHaveBeenCalledWith('/api/internal/users', expect.objectContaining({ method: 'POST' }))
  })

  it('行の編集の失敗も、その行のフォームの中に出す', async () => {
    mockUsersApi([admin, aida], (url, init) => url.endsWith(AIDA_ID) && init.method === 'PATCH'
      ? json({ error: 'username or email already exists', code: 'already_exists' }, 409) : undefined)
    renderUsersPage()
    const form = await openRow('相田')
    await userEvent.click(within(form).getByRole('button', { name: '保存' }))
    expect(await within(form).findByRole('alert')).toHaveTextContent('username or email already exists')
  })

  it('パスワードの再発行は確認のダイアログで確かめてから送り、一時パスワードはその行に出す', async () => {
    const fetchMock = mockUsersApi([admin, aida], url => url.endsWith('/reset-password')
      ? json({ ok: true, temporaryPassword: 'Mado-temporary-value' }) : undefined)
    renderUsersPage()
    const form = await openRow('相田')
    await userEvent.click(within(form).getByRole('button', { name: 'パスワードを再発行' }))
    const dialog = screen.getByRole('dialog', { name: 'パスワードを再発行' })
    expect(dialog).toHaveTextContent('「相田」のパスワードを再発行します。今のパスワードはすぐに使えなくなり、一時パスワードを一度だけ表示します。')
    expect(fetchMock).not.toHaveBeenCalledWith(`/api/internal/users/${AIDA_ID}/reset-password`, expect.anything())

    await userEvent.click(within(dialog).getByRole('button', { name: 'パスワードを再発行' }))
    expect(await within(form).findByText('Mado-temporary-value')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('自分の行は目印を付け、権限・状態・パスワードの再発行・削除を出さずに名前だけ保存する', async () => {
    const fetchMock = mockUsersApi([admin, aida])
    renderUsersPage()
    expect(await screen.findByText('（自分）')).toBeInTheDocument()
    const form = await openRow('Admin')
    expect(within(form).getByLabelText('権限')).toBeDisabled()
    expect(within(form).getByLabelText('状態')).toBeDisabled()
    expect(within(form).getByLabelText('権限')).toHaveAccessibleDescription('自分の権限と状態は変更できません。ほかの管理者に依頼してください。')
    expect(within(form).queryByRole('button', { name: 'パスワードを再発行' })).not.toBeInTheDocument()
    expect(within(form).queryByRole('button', { name: '削除' })).not.toBeInTheDocument()
    expect(within(form).getByRole('link', { name: 'Account' })).toHaveAttribute('href', '/settings/account')

    await userEvent.click(within(form).getByRole('button', { name: '保存' }))
    await waitFor(() => expect(requestBody(fetchMock, `/api/internal/users/${ADMIN_ID}`, 'PATCH')).toBeDefined())
    expect(requestBody(fetchMock, `/api/internal/users/${ADMIN_ID}`, 'PATCH')).not.toHaveProperty('status')
    expect(fetchMock).not.toHaveBeenCalledWith(`/api/internal/users/${ADMIN_ID}/roles`, expect.anything())
    expect(await within(form).findByRole('status')).toHaveTextContent('「Admin」を更新しました。')
  })

  it('一覧の状態と権限を、絞り込み・選択肢と同じ表記で出し、編集欄でも選んだ権限の説明を出す', async () => {
    // 権限の列は広い画面だけに出る。テストの matchMedia は既定でどのクエリにも一致する（= 狭い画面）。
    vi.spyOn(window, 'matchMedia').mockImplementation(query => ({
      matches: false, media: query, onchange: null,
      addListener: () => {}, removeListener: () => {},
      addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false,
    }))
    mockUsersApi([admin, aida])
    renderUsersPage()
    const row = (await screen.findByText('相田')).closest('tr')!
    expect(within(row).getByText('無効')).toHaveClass('status-badge')
    expect(within(row).getByText('Viewer')).toBeInTheDocument()

    const form = await openRow('相田')
    const role = within(form).getByLabelText('権限')
    expect(role).toHaveAccessibleDescription('Storageを閲覧できます。')
    await userEvent.selectOptions(role, 'curator')
    expect(role).toHaveAccessibleDescription('閲覧に加え、README・タグなどを編集できます。')
  })

  it('狭い画面で隠した認証の列は、行の詳細で列の見出しと同じ名前で出す', async () => {
    // テストの matchMedia は既定でどのクエリにも一致する（= 狭い画面）。
    mockUsersApi([admin, aida])
    renderUsersPage()
    await screen.findByText('相田')
    expect(screen.queryByRole('columnheader', { name: 'Authentication' })).not.toBeInTheDocument()

    const form = await openRow('相田')
    expect(within(form).getByText('Authentication').tagName).toBe('DT')
    // 列でないもの (内部ID) は、そのままの名前で出す。
    expect(within(form).getByText('内部ID').tagName).toBe('DT')
  })

  it('Local Userのメールアドレスは足したり直したりでき、SSOのユーザーは読み取り専用で送らない', async () => {
    const fetchMock = mockUsersApi([admin, aida, ssoUser])
    renderUsersPage()
    const localForm = await openRow('相田')
    const email = within(localForm).getByLabelText('メールアドレス（任意）')
    await userEvent.clear(email)
    await userEvent.type(email, 'fixed@example.jp')
    await userEvent.click(within(localForm).getByRole('button', { name: '保存' }))
    await waitFor(() => expect(requestBody(fetchMock, `/api/internal/users/${AIDA_ID}`, 'PATCH'))
      .toMatchObject({ email: 'fixed@example.jp', status: 'disabled' }))

    const ssoForm = await openRow('SSO User')
    expect(within(ssoForm).queryByLabelText('メールアドレス（任意）')).not.toBeInTheDocument()
    expect(within(ssoForm).getByText('sso@example.jp')).toBeInTheDocument()
    await userEvent.click(within(ssoForm).getByRole('button', { name: '保存' }))
    await waitFor(() => expect(requestBody(fetchMock, `/api/internal/users/${SSO_USER_ID}`, 'PATCH')).toBeDefined())
    expect(requestBody(fetchMock, `/api/internal/users/${SSO_USER_ID}`, 'PATCH')).not.toHaveProperty('email')
  })
})
