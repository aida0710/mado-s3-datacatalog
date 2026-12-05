import { render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AuthOverlay } from '../components/AuthOverlay'
import { AUTH_TITLE_ID, ChangePasswordPage, LoginPage } from './LoginPage'

afterEach(() => vi.restoreAllMocks())

const LOCAL_LOGIN_CONFIG = { localEnabled: true, oidc: { enabled: false as const } }

// マウスの画面かタッチ画面か。テストの matchMedia は既定でどのクエリにも一致する（= タッチ画面）。
function setPointer(pointer: 'fine' | 'coarse') {
  vi.spyOn(window, 'matchMedia').mockImplementation(query => ({
    matches: pointer === 'coarse' && query === '(pointer: coarse)', media: query, onchange: null,
    addListener: () => {}, removeListener: () => {},
    addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false,
  }))
}

describe('ログイン画面のフォーカス', () => {
  it('開いたら、すぐ打ち始められるようユーザー名の欄にフォーカスする', () => {
    setPointer('fine')
    render(<LoginPage config={LOCAL_LOGIN_CONFIG} onLoggedIn={async () => {}} />)
    expect(screen.getByLabelText('ユーザー名またはメールアドレス')).toHaveFocus()
  })

  it('session が切れて重ねて出すときも、ダイアログではなくユーザー名の欄にフォーカスする', () => {
    setPointer('fine')
    render(
      <AuthOverlay titleId={AUTH_TITLE_ID}>
        <LoginPage config={LOCAL_LOGIN_CONFIG} sessionExpired overlay onLoggedIn={async () => {}} />
      </AuthOverlay>,
    )
    expect(screen.getByLabelText('ユーザー名またはメールアドレス')).toHaveFocus()
  })

  it('タッチ画面では、画面のキーボードがカードを覆わないよう、欄にフォーカスしない', () => {
    setPointer('coarse')
    render(<LoginPage config={LOCAL_LOGIN_CONFIG} onLoggedIn={async () => {}} />)
    expect(screen.getByLabelText('ユーザー名またはメールアドレス')).not.toHaveFocus()
  })

  it('初回のパスワード変更の画面は、今のパスワードの欄にフォーカスする', () => {
    setPointer('fine')
    render(<ChangePasswordPage onChanged={async () => {}} />)
    expect(screen.getByLabelText('現在のパスワード')).toHaveFocus()
  })
})
