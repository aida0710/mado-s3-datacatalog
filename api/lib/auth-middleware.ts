import type { MiddlewareHandler } from 'hono'
import { getCookie } from 'hono/cookie'
import type { SessionStore } from './auth-session-store.js'
import { getRequestPrincipal, setSessionPrincipal } from './rbac.js'
import { apiError } from './api-error.js'

/** 無効にされた User の文。ログインと session の確認で同じ文にする。 */
export const ACCOUNT_DISABLED_MESSAGE = 'this account is disabled. Ask an administrator to enable it'

export interface SessionMiddlewareConfig {
  idleSeconds: number
  cookieName: string
}

/** 初期・一時passwordの変更前は、認証済みでも通常APIを利用させない。 */
export function requirePasswordChangeComplete(): MiddlewareHandler {
  return async (c, next) => {
    const principal = getRequestPrincipal(c)
    if (!principal) return c.json(apiError('authentication_required', 'unauthorized'), 401)
    if (principal.kind === 'user' && principal.user.mustChangePassword) {
      return c.json(apiError('password_change_required', 'password change required'), 403)
    }
    await next()
  }
}

export function requireSession(
  sessions: Pick<SessionStore, 'authenticateSession' | 'isDisabledAccountSession'>,
  config: SessionMiddlewareConfig,
): MiddlewareHandler {
  return async (c, next) => {
    const token = getCookie(c, config.cookieName)
    if (!token) return c.json(apiError('authentication_required', 'unauthorized'), 401)
    const principal = await sessions.authenticateSession(token, config.idleSeconds)
    if (!principal) {
      // 使っている間に User を無効にされたら、session が切れたのと分けて理由を返す (ログインと同じコード)。
      if (await sessions.isDisabledAccountSession(token)) return c.json(apiError('account_disabled', ACCOUNT_DISABLED_MESSAGE), 401)
      return c.json(apiError('authentication_required', 'unauthorized'), 401)
    }
    setSessionPrincipal(c, principal)
    await next()
  }
}
