import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext, type AuthContextValue } from '../lib/auth-context'
import { AUTH_FIXTURE } from '../lib/auth-fixture'
import { SignatureSettings } from './SignatureSettings'
import { authAsRole } from '../tests/authAsRole'

// /api/auth/profileの応答。保存したアカウントを返す。
function profileResponse(user: AuthContextValue['user']) {
  return new Response(JSON.stringify({ user }), { status: 200, headers: { 'Content-Type': 'application/json' } })
}

beforeEach(() => localStorage.clear())

/** Account の画面を開く。state は前の画面から渡された location.state。 */
function renderAccount(auth: AuthContextValue, state?: unknown) {
  const router = createMemoryRouter([
    { path: '/', element: <p>home</p> },
    { path: '/settings/account', element: <SignatureSettings /> },
  ], { initialEntries: [{ pathname: '/settings/account', state }] })
  render(<AuthContext.Provider value={auth}><RouterProvider router={router} /></AuthContext.Provider>)
  return router
}

describe('SignatureSettings', () => {
  it('アカウントの署名名が初期表示される', () => {
    renderAccount(AUTH_FIXTURE)
    expect(screen.getByLabelText('署名名')).toHaveValue('tanaka')
  })

  it.each(['button', 'enter'])('%sで保存すると空白を除いた署名をアカウントへ保存する', async action => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(profileResponse(AUTH_FIXTURE.user))
    const reload = vi.fn()
    const user = userEvent.setup()
    renderAccount({ ...AUTH_FIXTURE, reload })
    const input = screen.getByLabelText('署名名')
    fireEvent.change(input, { target: { value: '  sato  ' } })
    if (action === 'enter') await user.type(input, '{Enter}')
    else await user.click(screen.getByRole('button', { name: '保存' }))
    expect(fetchSpy).toHaveBeenCalledWith('/api/auth/profile', expect.objectContaining({
      body: JSON.stringify({ displayName: '田中', username: 'tanaka', signatureName: 'sato' }),
    }))
    expect(reload).toHaveBeenCalledOnce()
    expect(localStorage.length).toBe(0)
  })

  it('認証時はアカウント署名をAPIへ保存して再読込する', async () => {
    const reload = vi.fn().mockResolvedValue(undefined)
    const auth: AuthContextValue = {
      user: {
        id: '6f0f7b52-3c1e-4a0e-9d5b-2b7c1f0e8a11', username: 'aida', email: null, displayName: '相田',
        signatureName: '旧署名', roles: ['admin'], permissions: [], mustChangePassword: false, authMethods: ['local'],
      },
      logout: async () => {},
      reload,
    }
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(profileResponse(auth.user))
    const user = userEvent.setup()
    renderAccount(auth)

    const input = screen.getByLabelText('署名名')
    await user.clear(input)
    await user.type(input, '新しい署名')
    await user.click(screen.getByRole('button', { name: '保存' }))

    expect(fetchSpy).toHaveBeenCalledWith('/api/auth/profile', expect.objectContaining({
      method: 'PUT', body: JSON.stringify({ displayName: '相田', username: 'aida', signatureName: '新しい署名' }),
    }))
    expect(reload).toHaveBeenCalledOnce()
    expect(localStorage.length).toBe(0)
  })

  it('設定の末尾からサインアウトするとlogoutが呼ばれる', async () => {
    const logout = vi.fn().mockResolvedValue(undefined)
    const auth: AuthContextValue = {
      user: {
        id: 'user-1', username: 'aida', email: null, displayName: '相田',
        signatureName: '相田', roles: ['admin'], permissions: [], mustChangePassword: false, authMethods: ['local'],
      },
      logout,
      reload: async () => {},
    }
    const user = userEvent.setup()
    const router = renderAccount(auth)

    expect(screen.getByRole('heading', { name: 'アカウントと署名の管理' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Account' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'サインアウト' }))
    expect(logout).toHaveBeenCalledOnce()
    // 次にこの端末でサインインした人が、前の人の Account を開いたままにならないよう、ホームへ移る。
    expect(router.state.location.pathname).toBe('/')
  })

  it('空の欄は保存を押せるままにし、押したら理由を欄の下に出して送らない', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    const user = userEvent.setup()
    renderAccount(AUTH_FIXTURE)
    const displayName = screen.getByRole('textbox', { name: '表示名' })
    await user.clear(displayName)

    const save = screen.getByRole('button', { name: '保存' })
    expect(save).toBeEnabled()
    await user.click(save)
    expect(displayName).toHaveAccessibleDescription('表示名を入力してください')
    expect(displayName).toHaveFocus()
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('ユーザーIDに使えない文字があれば、欄の下の規則に合っていないと出して送らない', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    const user = userEvent.setup()
    renderAccount(AUTH_FIXTURE)
    const username = screen.getByRole('textbox', { name: 'ユーザーID（ログインID）' })
    expect(username).toHaveAccessibleDescription('英数字で始め、英数字と「_」「.」「-」を使って64文字以内。')
    expect(username).not.toHaveAttribute('pattern')

    await user.clear(username)
    await user.type(username, 'admin user')
    await user.click(screen.getByRole('button', { name: '保存' }))
    expect(username).toHaveAttribute('aria-invalid', 'true')
    // 規則はいつも出ている説明に任せ、誤りでは同じ規則を繰り返さない。読み上げでは説明と誤りを続けて読む。
    expect(username).toHaveAccessibleDescription('英数字で始め、英数字と「_」「.」「-」を使って64文字以内。 上の規則に合っていません')
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('確認のパスワードが合わなければ、確認の欄の下に出し、プロフィールの側には出さない', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    const user = userEvent.setup()
    renderAccount(AUTH_FIXTURE)
    await user.click(screen.getByText('パスワードを変更'))
    await user.type(screen.getByLabelText('現在のパスワード'), 'current-password-1')
    await user.type(screen.getByLabelText(/^新しいパスワード（12文字以上）/), 'new-password-123')
    const confirmation = screen.getByLabelText('新しいパスワード（確認）')
    await user.type(confirmation, 'new-password-999')
    await user.click(screen.getByRole('button', { name: '変更' }))

    expect(confirmation).toHaveAttribute('aria-invalid', 'true')
    expect(confirmation).toHaveAccessibleDescription('新しいパスワードが一致しません')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('パスワードの変更で API が断ったら、変更のボタンの下に出してフォーカスを移す', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(
      JSON.stringify({ code: 'invalid_credentials', error: 'current password is incorrect' }),
      { status: 400, headers: { 'Content-Type': 'application/json' } },
    ))
    const user = userEvent.setup()
    renderAccount(AUTH_FIXTURE)
    await user.click(screen.getByText('パスワードを変更'))
    await user.type(screen.getByLabelText('現在のパスワード'), 'wrong-password-1')
    await user.type(screen.getByLabelText(/^新しいパスワード（12文字以上）/), 'new-password-123')
    await user.type(screen.getByLabelText('新しいパスワード（確認）'), 'new-password-123')
    await user.click(screen.getByRole('button', { name: '変更' }))

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('current password is incorrect')
    expect(alert.closest('details')).not.toBeNull()
    // ボタンが画面の下端にあると誤りは画面の外になるので、そこまで送ってフォーカスを移す。
    expect(alert).toHaveFocus()
  })

  it('自分のロールと、そのロールでできることを出す', () => {
    renderAccount(authAsRole('curator'))

    const roles = screen.getByText('権限').closest('.account-roles') as HTMLElement
    expect(roles).toHaveTextContent('Curator — 内容編集')
    expect(roles).toHaveTextContent('閲覧に加え、README・タグなどを編集できます。')
  })

  it('Access を開けずに移ってきたら、その理由を出し、履歴からは知らせを外す', async () => {
    const router = renderAccount(authAsRole('viewer'), { redirectedFrom: 'access' })

    expect(screen.getByRole('status')).toHaveTextContent('Accessを開く権限がないため、Accountを表示しました。')
    await waitFor(() => expect(router.state.location.state).toBeNull())
  })
})
