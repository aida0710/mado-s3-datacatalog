import { Hono } from 'hono'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPools, closePools } from '../db.js'
import type { AuditWriter } from '../lib/audit.js'
import { auditActivity } from '../lib/audit-activity.js'
import { setSessionPrincipal } from '../lib/rbac.js'
import { mountSettingsRoutes } from './settings.js'

const RW = process.env.MDC_TEST_DATABASE_URL
  ?? 'postgres://dashboard_rw:CHANGEME@localhost:5432/dashboard_test'
const RO = RW.replace('dashboard_rw', 'dashboard_ro')
const pools = createPools({ rw: RW, ro: RO })

const app = new Hono()
mountSettingsRoutes(app, { pools })

beforeEach(async () => {
  // app_settings は接続に紐づかないので TRUNCATE storage_connections CASCADE では
  // 消えない。マイグレーションの初期値と同じ状態に戻す。
  await pools.rw.query('TRUNCATE app_settings')
  await pools.rw.query(
    `INSERT INTO app_settings(key, value) VALUES ('tags_enabled', 'true')`,
  )
})
afterAll(() => closePools(pools))

describe('アプリ設定', () => {
  it('GET /settings は全設定を key-value で返す', async () => {
    const res = await app.request('/settings')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ tags_enabled: 'true' })
  })

  it('PUT /settings/:key で値を更新できる', async () => {
    const res = await app.request('/settings/tags_enabled', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ value: 'false' }),
    })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true })

    expect(await (await app.request('/settings')).json())
      .toEqual({ tags_enabled: 'false' })
  })

  it('PUT は冪等 (upsert で行は増えない)', async () => {
    for (const v of ['false', 'false', 'true']) {
      await app.request('/settings/tags_enabled', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ value: v }),
      })
    }
    const r = await pools.ro.query('SELECT count(*)::int AS n FROM app_settings')
    expect(r.rows[0].n).toBe(1)
    expect(await (await app.request('/settings')).json())
      .toEqual({ tags_enabled: 'true' })
  })

  it('変えたときは、監査の記録に機能の名前と前後の値を残す', async () => {
    const finish = vi.fn().mockResolvedValue(undefined)
    const audited = new Hono()
    audited.use('*', async (c, next) => {
      setSessionPrincipal(c, { kind: 'user', sessionId: 's', user: {
        id: '00000000-0000-4000-8000-000000000001', username: 'admin', email: null, displayName: 'Admin',
        signatureName: 'Admin', status: 'active', roles: ['admin'], permissions: ['settings:manage'],
        mustChangePassword: false, authMethods: ['local'],
      } })
      await next()
    })
    audited.use('*', auditActivity({ start: vi.fn().mockResolvedValue(7), finish, discard: vi.fn(), write: vi.fn() } as unknown as AuditWriter))
    mountSettingsRoutes(audited, { pools })

    await audited.request('/settings/tags_enabled', {
      method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ value: 'false' }),
    })
    expect(finish).toHaveBeenCalledWith(7, 'success', expect.objectContaining({
      target: { displayName: 'Tags' },
      changes: [{ field: 'tags_enabled', label: 'Tags', before: 'true', after: 'false' }],
    }))
  })

  // 未知のキーを弾く。UI のタイプミスや古いクライアントが設定表を汚さないように。
  it('PUT は知らない key を拒否する', async () => {
    const res = await app.request('/settings/nope', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ value: 'true' }),
    })
    expect(res.status).toBe(400)
    const r = await pools.ro.query(`SELECT count(*)::int AS n FROM app_settings WHERE key = 'nope'`)
    expect(r.rows[0].n).toBe(0)
  })

  it('PUT は文字列以外の値を拒否する', async () => {
    const res = await app.request('/settings/tags_enabled', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ value: false }),
    })
    expect(res.status).toBe(400)
    // 値は変わらない。
    expect(await (await app.request('/settings')).json())
      .toEqual({ tags_enabled: 'true' })
  })
})
