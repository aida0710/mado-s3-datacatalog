import { Hono } from 'hono'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { closePools, createPools } from '../db.js'
import { createAuditWriter } from '../lib/audit.js'
import { createUserStore } from '../lib/auth-user-store.js'
import { createCredentialStore } from '../lib/auth-credential-store.js'
import { setSessionPrincipal } from '../lib/rbac.js'
import { mountAdminUsersRoutes } from './admin-users.js'

const RW = process.env.MDC_TEST_DATABASE_URL
  ?? 'postgres://dashboard_rw:CHANGEME@localhost:5432/dashboard_test'
const pools = createPools({ rw: RW, ro: RW.replace('dashboard_rw', 'dashboard_ro') })
const users = createUserStore(pools.rw)
const credentials = createCredentialStore(pools.rw)
const audit = createAuditWriter(pools.rw)
let app: Hono
let adminId: string

beforeEach(async () => {
  await pools.rw.query('TRUNCATE audit_events, service_accounts, auth_users CASCADE')
  const admin = await users.createUser({ username: 'admin', email: 'admin@example.com', displayName: 'Admin', roles: ['admin'] })
  adminId = admin.id
  app = new Hono()
  app.use('*', async (c, next) => {
    setSessionPrincipal(c, { kind: 'user', sessionId: 'test', user: admin })
    await next()
  })
  mountAdminUsersRoutes(app, {
    users,
    credentials,
    audit,
    ssoRoleMapping: { 'mado-users': 'viewer', 'mado-admins': 'admin' },
  })
})
afterAll(() => closePools(pools))

describe('ユーザー管理 route', () => {
  it('User一覧と実際のSSO Role mappingを返す', async () => {
    const res = await app.request('/users')
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({
      ssoRoleMapping: { 'mado-users': 'viewer', 'mado-admins': 'admin' },
    })
  })

  it('最後のactive adminを無効化できない', async () => {
    // 自分の無効化は別の理由で断るので、操作する人の DB の Role を外して、相手を最後の admin にする。
    const other = await users.createUser({ username: 'other-admin', displayName: 'Other Admin', roles: ['admin'] })
    await users.replaceUserRoles(adminId, ['viewer'], null)
    const res = await app.request(`/users/${other.id}`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'disabled' }),
    })
    expect(res.status).toBe(409)
    expect(await res.json()).toMatchObject({ code: 'last_active_admin' })
  })

  it('Local Userを作成し一時passwordを一度だけ返す', async () => {
    const create = await app.request('/users', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'new-user', email: 'new@example.com', displayName: 'New', roles: ['viewer'] }),
    })
    expect(create.status).toBe(201)
    const user = (await create.json() as { user: { id: string } }).user
    const reset = await app.request(`/users/${user.id}/reset-password`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}',
    })
    expect(reset.status).toBe(200)
    expect((await reset.json() as { temporaryPassword: string }).temporaryPassword.length).toBeGreaterThan(20)
    const credential = await credentials.findLocalCredentialByLogin('new@example.com')
    expect(credential?.mustChangePassword).toBe(true)
  })

  it('ユーザーを編集し変更前後をauditへ残す。Local Userのメールアドレスは足したり直したりできる', async () => {
    const user = await users.createUser({ username: 'before', email: 'typo@example.com', displayName: 'Before', roles: ['viewer'] })
    const update = await app.request(`/users/${user.id}`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'after', displayName: 'After', email: 'Fixed@example.com' }),
    })
    expect(update.status).toBe(200)
    expect(await update.json()).toMatchObject({ user: { username: 'after', email: 'fixed@example.com', displayName: 'After' } })
    const event = await pools.rw.query<{ details: { changes: Array<{ field: string; before: unknown; after: unknown }> } }>(
      `SELECT details FROM audit_events WHERE action = 'user.update' ORDER BY id DESC LIMIT 1`,
    )
    expect(event.rows[0].details.changes).toEqual(expect.arrayContaining([
      expect.objectContaining({ field: 'username', before: 'before', after: 'after' }),
      expect.objectContaining({ field: 'email', before: 'typo@example.com', after: 'fixed@example.com' }),
    ]))
    const removed = await app.request(`/users/${user.id}`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: null }),
    })
    expect(await removed.json()).toMatchObject({ user: { email: null } })
  })

  it('SSOで入ったユーザーのメールアドレスはIdPが正本なので変えさせない', async () => {
    const user = await users.createUser({ username: 'sso-user', email: 'sso@example.com', displayName: 'SSO', roles: ['viewer'] })
    await pools.rw.query(
      `INSERT INTO auth_oidc_identities (issuer, subject, user_id, email_at_login)
       VALUES ('https://idp.example.com', 'subject-1', $1, 'sso@example.com')`, [user.id],
    )
    const res = await app.request(`/users/${user.id}`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'other@example.com' }),
    })
    expect(res.status).toBe(409)
    expect(await res.json()).toMatchObject({ code: 'sso_email_managed' })
    expect((await users.getUser(user.id))?.email).toBe('sso@example.com')
  })

  it('ユーザーIDが決まりに合わなければ、項目と使える文字を返す', async () => {
    const res = await app.request('/users', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'access bad id!', displayName: 'Bad', roles: ['viewer'] }),
    })
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({
      code: 'invalid_request',
      error: 'username: must start with a letter or digit and contain only letters, digits, "_", "." and "-" (up to 64 characters)',
    })
    const good = await app.request('/users', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'good.id-01_a', displayName: 'Good', roles: ['viewer'] }),
    })
    expect(good.status).toBe(201)
  })

  it('自分の権限の変更と無効化は断り、自分では戻せない状態にしない', async () => {
    const roles = await app.request(`/users/${adminId}/roles`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ roles: ['viewer'] }),
    })
    expect(roles.status).toBe(409)
    expect(await roles.json()).toMatchObject({ code: 'cannot_change_own_roles' })
    const disable = await app.request(`/users/${adminId}`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'disabled' }),
    })
    expect(disable.status).toBe(409)
    expect(await disable.json()).toMatchObject({ code: 'cannot_change_own_status' })
    // 名前の変更は、権限・状態と同じ保存で送られても通す。
    const rename = await app.request(`/users/${adminId}`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ displayName: 'Renamed Admin', status: 'active' }),
    })
    expect(rename.status).toBe(200)
    expect(await users.getUser(adminId)).toMatchObject({ roles: ['admin'], status: 'active', displayName: 'Renamed Admin' })
  })

  it('同じユーザー情報・権限の再保存はauditへ残さない', async () => {
    const user = await users.createUser({ username: 'same', displayName: 'Same', roles: ['viewer'] })
    expect((await app.request(`/users/${user.id}`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'same', displayName: 'Same', status: 'active' }),
    })).status).toBe(200)
    expect((await app.request(`/users/${user.id}/roles`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ roles: ['viewer'] }),
    })).status).toBe(200)
    const events = await pools.rw.query<{ count: string }>(
      `SELECT count(*)::text AS count FROM audit_events
        WHERE resource_id = $1 AND action IN ('user.update', 'user.roles.update')`, [user.id],
    )
    expect(events.rows[0].count).toBe('0')
  })

  it('自分自身は削除できず、別ユーザーは削除してauditへ残す', async () => {
    expect((await app.request(`/users/${adminId}`, { method: 'DELETE' })).status).toBe(409)
    const user = await users.createUser({ username: 'delete-me', displayName: 'Delete Me', roles: ['viewer'] })
    expect((await app.request(`/users/${user.id}`, { method: 'DELETE' })).status).toBe(200)
    expect(await users.getUser(user.id)).toBeNull()
    const tombstone = await pools.rw.query<{ status: string; deleted_at: Date | null }>(
      `SELECT status, deleted_at FROM auth_users WHERE id = $1`, [user.id],
    )
    expect(tombstone.rows[0]).toMatchObject({ status: 'disabled' })
    expect(tombstone.rows[0].deleted_at).toBeInstanceOf(Date)
    const event = await pools.rw.query<{ action: string; details: { target: { username: string } } }>(
      `SELECT action, details FROM audit_events WHERE action = 'user.delete' ORDER BY id DESC LIMIT 1`,
    )
    expect(event.rows[0]).toMatchObject({ action: 'user.delete', details: { target: { username: 'delete-me' } } })
  })

  it('初期パスワードが 1024 byte を超えると 400 にし、User も作らない', async () => {
    // 日本語 1 文字は 3 byte。文字数では 1024 以下でも byte では超える。
    const tooLong = 'あ'.repeat(400)
    const res = await app.request('/users', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'long-password', displayName: 'Long', roles: ['viewer'], password: tooLong }),
    })
    expect(res.status).toBe(400)
    expect((await users.listUsers()).map(user => user.username)).not.toContain('long-password')
  })

  it('初期パスワード付きで作った User は、次回の変更が必須になる', async () => {
    const res = await app.request('/users', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'with-password', displayName: 'With', roles: ['viewer'], password: 'initial-password-123' }),
    })
    expect(res.status).toBe(201)
    expect((await credentials.findLocalCredentialByLogin('with-password'))?.mustChangePassword).toBe(true)
  })
})
