import { Hono } from 'hono'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { closePools, createPools } from '../db.js'
import { createAuditWriter } from '../lib/audit.js'
import { createUserStore } from '../lib/auth-user-store.js'
import { setSessionPrincipal } from '../lib/rbac.js'
import { mountAuditRoutes } from './audit.js'

const RW = process.env.MDC_TEST_DATABASE_URL
  ?? 'postgres://dashboard_rw:CHANGEME@localhost:5432/dashboard_test'
const pools = createPools({ rw: RW, ro: RW.replace('dashboard_rw', 'dashboard_ro') })
const audit = createAuditWriter(pools.rw)
const users = createUserStore(pools.rw)
let application: Hono

beforeEach(async () => {
  await pools.rw.query('TRUNCATE audit_events, auth_users CASCADE')
  const admin = await users.createUser({ displayName: 'Admin', username: 'admin', roles: ['admin'] })
  const viewer = await users.createUser({ displayName: '閲覧担当', username: 'access_viewer', roles: ['viewer'] })
  application = new Hono()
  application.use('*', async (c, next) => {
    setSessionPrincipal(c, { kind: 'user', sessionId: 'fixture', user: { ...admin, permissions: ['audit:read'] } })
    await next()
  })
  mountAuditRoutes(application, { pool: pools.ro })

  const record = (input: { userId: string; action: string; resourceId: string; target?: string; occurredAt: string }) =>
    audit.write({
      actor: { type: 'user', userId: input.userId }, action: input.action, outcome: 'success',
      resourceType: 'fixture', resourceId: input.resourceId,
      details: input.target ? { target: { displayName: input.target } } : {},
    }).then(() => pools.rw.query(
      'UPDATE audit_events SET occurred_at = $1 WHERE id = (SELECT max(id) FROM audit_events)', [input.occurredAt]))
  await record({ userId: admin.id, action: 'user.roles.update', resourceId: viewer.id, target: '閲覧担当', occurredAt: '2026-12-03T10:00:00+09:00' })
  await record({ userId: viewer.id, action: 'access_token.update', resourceId: 'token-1', target: 'Capacity 50% export', occurredAt: '2026-12-04T10:00:00+09:00' })
  await record({ userId: admin.id, action: 'connection.delete', resourceId: 'example-connection', occurredAt: '2026-12-04T11:00:00+09:00' })
})
afterAll(() => closePools(pools))

async function actions(query: Record<string, string>) {
  const response = await application.request(`/audit-events?${new URLSearchParams(query)}`)
  expect(response.status).toBe(200)
  return ((await response.json()) as { events: Array<{ action: string }> }).events.map(event => event.action)
}

describe('監査ログの絞り込み', () => {
  it('操作の種類で絞り込む', async () => {
    expect(await actions({ category: 'accessTokens' })).toEqual(['access_token.update'])
    expect(await actions({ category: 'users' })).toEqual(['user.roles.update'])
  })

  it('操作者は表示名でもユーザーIDでも探せ、_ は任意の1文字として扱わない', async () => {
    expect(await actions({ actor: '閲覧' })).toEqual(['access_token.update'])
    expect(await actions({ actor: 'access_viewer' })).toEqual(['access_token.update'])
    expect(await actions({ actor: 'access-viewer' })).toEqual([])
  })

  it('対象は記録した名前でもIDでも探せ、% は文字のまま比べる', async () => {
    expect(await actions({ target: '閲覧担当' })).toEqual(['user.roles.update'])
    expect(await actions({ target: 'example-connection' })).toEqual(['connection.delete'])
    expect(await actions({ target: '50%' })).toEqual(['access_token.update'])
    expect(await actions({ target: '5%' })).toEqual([])
  })

  it('期間は from を含み to を含まない', async () => {
    expect(await actions({ from: '2026-12-04T00:00:00+09:00', to: '2026-12-04T11:00:00+09:00' })).toEqual(['access_token.update'])
  })
})
