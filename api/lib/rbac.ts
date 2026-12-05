import type { Context, MiddlewareHandler } from 'hono'
import type { RequestPrincipal, SessionPrincipal } from './auth-types.js'
import { hasPermission } from './auth-types.js'
import { apiError } from './api-error.js'

const PRINCIPAL_KEY = 'madoPrincipal'

export function setSessionPrincipal(c: Context, principal: SessionPrincipal): void {
  setRequestPrincipal(c, principal)
}

export function setRequestPrincipal(c: Context, principal: RequestPrincipal): void {
  c.set(PRINCIPAL_KEY, principal)
}

export function getRequestPrincipal(c: Context): RequestPrincipal | null {
  return c.get(PRINCIPAL_KEY) as RequestPrincipal | undefined ?? null
}

export function getSessionPrincipal(c: Context): SessionPrincipal | null {
  const got = c.get(PRINCIPAL_KEY) as SessionPrincipal | undefined
  return got?.kind === 'user' ? got : null
}

/**
 * 権限が足りないときの 403 の本文。画面は API の文をそのまま出すので、文にも足りない権限を書き、
 * 何を頼めばよいかが分かるようにする。プログラム向けには同じ値を permission の項目に置く。
 */
export function forbiddenBody(permission: string) {
  return { ...apiError('forbidden', `forbidden: requires ${permission}`), permission }
}

export function requirePermission(permission: string): MiddlewareHandler {
  return async (c, next) => {
    const principal = getRequestPrincipal(c)
    if (!principal) return c.json(apiError('authentication_required', 'unauthorized'), 401)
    if (!hasPermission(principal, permission)) return c.json(forbiddenBody(permission), 403)
    await next()
  }
}
