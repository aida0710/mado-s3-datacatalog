import type { CheckedSession } from './api/auth-client'
import type { AuthUser } from './auth-context'

/**
 * AuthGate が持つログインの状態。
 * session が切れても、同じ User で入り直せば書きかけの本文などを続きから使えるよう、
 * 今の session の User（user）とは別に、画面を描いている User（screenUser）を持つ。
 */
export interface AuthSessionState {
  /** 今の session の User。session が無ければ null。 */
  user: AuthUser | null
  /** 画面（AuthGate の children）を描いている User。null なら残す画面は無い。 */
  screenUser: AuthUser | null
  /** ログイン中に session が切れたか。ログイン画面で理由を伝える。 */
  sessionExpired: boolean
  /** User を無効にされて session が止まったときの API の文。ログイン画面で、切れた理由としてそのまま出す。 */
  accountDisabledMessage: string | null
  /** 利用者がサインアウトした直後か。ログイン画面で、サインアウトできたことを伝える。 */
  signedOut: boolean
  /**
   * mado S3 Data Catalog からはサインアウトしたが、SSO（IdP）側のサインアウトができなかったか。
   * IdP の session が残ると、同じブラウザで「SSO で続行」を押した人が前の User として入れるので、
   * ログイン画面で伝える。
   */
  idpLogoutIncomplete: boolean
}

export type AuthSessionEvent =
  /** /api/auth/me で今の session を確かめた。user が null なら session が無い。 */
  | ({ type: 'checked' } & CheckedSession)
  | { type: 'loggedOut'; idpLogoutUnavailable?: boolean }

export const SIGNED_OUT: AuthSessionState = {
  user: null, screenUser: null, sessionExpired: false, accountDisabledMessage: null, signedOut: false, idpLogoutIncomplete: false,
}

export function nextAuthSession(state: AuthSessionState, event: AuthSessionEvent): AuthSessionState {
  if (event.type === 'loggedOut') return { ...SIGNED_OUT, signedOut: true, idpLogoutIncomplete: event.idpLogoutUnavailable === true }
  const { user } = event
  if (!user) {
    // ログイン中（state.user がある）に session が無くなったら、切れたと伝える。
    // 画面は、入り直すまで残す。
    return {
      user: null,
      screenUser: state.screenUser,
      sessionExpired: state.sessionExpired || state.user !== null,
      accountDisabledMessage: event.accountDisabledMessage,
      signedOut: state.signedOut,
      idpLogoutIncomplete: state.idpLogoutIncomplete,
    }
  }
  return {
    user,
    screenUser: screenUserAfterCheck(state.screenUser, user),
    sessionExpired: false,
    accountDisabledMessage: null,
    signedOut: false,
    idpLogoutIncomplete: false,
  }
}

// 入り直した User で、どの画面を描くかを決める。別の User の画面は、その User に見せない。
function screenUserAfterCheck(screenUser: AuthUser | null, user: AuthUser): AuthUser | null {
  if (!user.mustChangePassword) return user
  // パスワードを変えるまでは画面を使わせない。同じ User の画面は、変えたあとに戻れるよう残す。
  return screenUser?.id === user.id ? screenUser : null
}
