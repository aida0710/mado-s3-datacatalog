import { Hono } from 'hono'
import { afterAll, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { closePools, createPools } from '../db.js'
import { createUserStore } from '../lib/auth-user-store.js'
import { createServiceKeyAuthenticator } from '../lib/service-key-authenticator.js'
import { createAccessTokenStore } from '../lib/access-token-store.js'
import * as keyRecords from '../lib/service-account-key-record.js'
import { createAuditWriter } from '../lib/audit.js'
import { setSessionPrincipal } from '../lib/rbac.js'
import { requireServiceKeyScope } from '../lib/service-key-auth.js'
import { mountAccessTokenRoutes } from './access-tokens.js'
import type { AccessToken } from '../lib/access-token-types.js'
import { readConnectionNames } from '../lib/audit-targets.js'

const connection = process.env.MDC_TEST_DATABASE_URL
// このテストは認証の表を初期化するので、代わりにほかの開発者のDBを使うことは決してしない。
if (!connection || !new URL(connection).pathname.endsWith('_test')) {
  throw new Error('Set MDC_TEST_DATABASE_URL explicitly to an isolated database ending in _test')
}
const pools = createPools({ rw: connection, ro: connection.replace('dashboard_rw', 'dashboard_ro') })
const users = createUserStore(pools.rw)
const authenticate = createServiceKeyAuthenticator(pools.rw)
const tokens = createAccessTokenStore(pools.rw)
let application: Hono

beforeEach(async () => {
  await pools.rw.query('TRUNCATE audit_events, service_accounts, auth_users CASCADE')
  const user = await users.createUser({ displayName: 'Admin', roles: ['admin'], email: 'admin@example.test' })
  application = new Hono()
  application.use('*', async (context, next) => {
    setSessionPrincipal(context, { kind: 'user', sessionId: 'fixture', user })
    await next()
  })
  mountAccessTokenRoutes(application, { store: tokens, audit: createAuditWriter(pools.rw),
    readConnectionNames: connectionIds => readConnectionNames(pools.ro, connectionIds) })
  application.get('/probe/metrics:read', requireServiceKeyScope({ authenticate, scope: 'metrics:read' }),
    context => context.json({ ok: true }))
})
afterAll(() => closePools(pools))

function request(input: { path?: string; method?: string; body?: unknown }) {
  return application.request(`/access-tokens${input.path ?? ''}`, {
    method: input.method ?? 'GET',
    headers: { 'Content-Type': 'application/json' },
    ...(input.body === undefined ? {} : { body: JSON.stringify(input.body) }),
  })
}
async function issue(overrides: Record<string, unknown> = {}) {
  const response = await request({ method: 'POST', body: {
    name: 'ML Tracking', description: 'Training integration',
    permissions: ['capacity:read'], connections: ['*'], ...overrides,
  } })
  expect(response.status).toBe(201)
  return response.json() as Promise<{ accessToken: AccessToken; token: string }>
}

describe('一階層のアクセストークン管理', () => {
  it('発行した値は権限から決まるscopeで連携APIに通り、一覧と監査には秘密を含めない', async () => {
    const issued = await issue({ permissions: ['capacity:read', 'tags:read'] })
    expect(issued.accessToken.scopes).toEqual(['metrics:read'])
    expect((await application.request('/probe/metrics:read', { headers: { authorization: `Bearer ${issued.token}` } })).status).toBe(200)
    const list = await request({})
    expect(list.headers.get('Cache-Control')).toBe('no-store')
    const body = await list.json()
    expect(body).toMatchObject({ tokens: [{ id: issued.accessToken.id, name: 'ML Tracking', revision: 1 }] })
    expect(JSON.stringify(body)).not.toContain(issued.token)
    const stored = await pools.rw.query('SELECT secret_hash FROM service_account_keys WHERE id = $1', [issued.accessToken.id])
    expect(stored.rows[0].secret_hash).toHaveLength(32)
    const audit = await pools.rw.query('SELECT * FROM audit_events')
    expect(JSON.stringify(audit.rows)).not.toContain(issued.token)
    expect(audit.rows).toHaveLength(1)
  })

  it('無効化は元に戻せ、削除すると認証と再発行ができず履歴は残る', async () => {
    const issued = await issue()
    const id = issued.accessToken.id
    expect((await request({ path: `/${id}`, method: 'PATCH', body: { status: 'disabled', expectedRevision: 1 } })).status).toBe(200)
    expect(await authenticate(issued.token)).toBeNull()
    expect((await request({ path: `/${id}`, method: 'PATCH', body: { status: 'active', expectedRevision: 2 } })).status).toBe(200)
    expect(await authenticate(issued.token)).not.toBeNull()
    expect((await request({ path: `/${id}?expectedRevision=3`, method: 'DELETE' })).status).toBe(200)
    expect(await authenticate(issued.token)).toBeNull()
    expect(await tokens.listTokens()).toEqual([])
    expect((await request({ path: `/${id}/regenerate`, method: 'POST', body: { expectedRevision: 4 } })).status).toBe(404)
    expect((await request({ path: `/${id}`, method: 'PATCH', body: { status: 'active', expectedRevision: 4 } })).status).toBe(404)
    expect((await pools.rw.query('SELECT id FROM service_account_keys WHERE id = $1', [id])).rowCount).toBe(1)
    expect((await pools.rw.query('SELECT action FROM audit_events WHERE resource_id = $1', [id])).rows.map(row => row.action))
      .toEqual(['access_token.create', 'access_token.disable', 'access_token.enable', 'access_token.delete'])
  })

  it('再発行は旧値を直ちに失効し、識別子と権限と無効状態を保つ', async () => {
    const issued = await issue()
    await request({ path: `/${issued.accessToken.id}`, method: 'PATCH', body: { status: 'disabled', expectedRevision: 1 } })
    const response = await request({ path: `/${issued.accessToken.id}/regenerate`, method: 'POST', body: { expectedRevision: 2 } })
    const regenerated = await response.json() as typeof issued
    expect(response.status).toBe(200)
    expect(regenerated.token).not.toBe(issued.token)
    expect(regenerated.accessToken).toMatchObject({ id: issued.accessToken.id, status: 'disabled', scopes: issued.accessToken.scopes, revision: 3 })
    expect(regenerated.accessToken.regeneratedAt).not.toBeNull()
    await request({ path: `/${issued.accessToken.id}`, method: 'PATCH', body: { status: 'active', expectedRevision: 3 } })
    expect(await authenticate(issued.token)).toBeNull()
    expect(await authenticate(regenerated.token)).not.toBeNull()
    expect(JSON.stringify(await tokens.listTokens())).not.toContain(regenerated.token)
  })

  it('同じ表示からの再発行が競合すると一方だけが成功する', async () => {
    const issued = await issue()
    const responses = await Promise.all([1, 2].map(() => request({
      path: `/${issued.accessToken.id}/regenerate`, method: 'POST', body: { expectedRevision: 1 },
    })))
    expect(responses.map(response => response.status).sort()).toEqual([200, 409])
    const successful = await responses.find(response => response.status === 200)!.json() as typeof issued
    expect(await authenticate(successful.token)).not.toBeNull()
    expect(await authenticate(issued.token)).toBeNull()
    expect((await pools.rw.query("SELECT id FROM audit_events WHERE action = 'access_token.regenerate'")).rowCount).toBe(1)
  })

  it('権限を更新すると既存の値のまま許可とscopeが変わり、説明の省略では消えない', async () => {
    const issued = await issue()
    const response = await request({ path: `/${issued.accessToken.id}`, method: 'PATCH', body: {
      permissions: ['settings:read'], connections: [], expectedRevision: 1,
    } })
    expect(response.status).toBe(200)
    expect(await authenticate(issued.token)).toMatchObject({ scopes: [] })
    const saved = (await response.json() as { accessToken: AccessToken }).accessToken
    expect(saved.description).toBe('Training integration')
    expect((await application.request('/probe/metrics:read', { headers: { authorization: `Bearer ${issued.token}` } })).status).toBe(403)
    expect((await request({ path: `/${issued.accessToken.id}`, method: 'PATCH', body: { status: 'disabled', expectedRevision: 1 } })).status).toBe(409)
    expect((await tokens.listTokens())[0].status).toBe('active')
  })

  it('用途のないキー・接続のない容量の読み取り・過去の期限は発行しない', async () => {
    for (const body of [
      { name: 'no permissions', permissions: [] },
      { name: 'capacity without connections', permissions: ['capacity:read'] },
      { name: 'past', permissions: ['capacity:read'], connections: ['*'], expiresAt: '2000-01-01T00:00:00Z' },
      // 連携scopeは権限から決まるので、入力では受け付けない。
      { name: 'scopes only', scopes: ['metrics:read'] },
      { name: 'scopes beside permissions', scopes: ['metrics:read'], permissions: ['capacity:read'], connections: ['*'] },
    ]) expect((await request({ method: 'POST', body })).status, body.name).toBe(400)
    expect(await tokens.listTokens()).toEqual([])
    expect((await pools.rw.query('SELECT id FROM service_accounts')).rowCount).toBe(0)
  })

  it('管理権限のない利用者は一覧・発行・操作を行えない', async () => {
    const issued = await issue()
    const viewer = await users.createUser({ displayName: 'Viewer', roles: ['viewer'], email: 'viewer@example.test' })
    const limited = new Hono()
    limited.use('*', async (context, next) => {
      setSessionPrincipal(context, { kind: 'user', sessionId: 'fixture', user: viewer })
      await next()
    })
    mountAccessTokenRoutes(limited, { store: tokens, audit: createAuditWriter(pools.rw),
      readConnectionNames: connectionIds => readConnectionNames(pools.ro, connectionIds) })
    for (const [method, path] of [['GET', ''], ['POST', ''], ['PATCH', `/${issued.accessToken.id}`], ['POST', `/${issued.accessToken.id}/regenerate`], ['DELETE', `/${issued.accessToken.id}`]]) {
      expect((await limited.request(`/access-tokens${path}`, { method })).status).toBe(403)
    }
    expect(await authenticate(issued.token)).not.toBeNull()
  })

  it('不正な識別子で更新・再発行・削除を要求しても状態を変えない', async () => {
    const issued = await issue()
    for (const input of [
      { path: '/invalid', method: 'PATCH', body: { status: 'disabled', expectedRevision: 1 } },
      { path: '/invalid/regenerate', method: 'POST', body: { expectedRevision: 1 } },
      { path: '/invalid?expectedRevision=1', method: 'DELETE' },
    ]) expect((await request(input)).status).toBe(400)
    expect(await authenticate(issued.token)).not.toBeNull()
    expect((await tokens.listTokens())[0].revision).toBe(1)
  })

  it('監査の詳細には、変わった項目だけを前と後の値で残し、scopeやrevisionは残さない', async () => {
    const issued = await issue({ permissions: ['capacity:read'], description: '' })
    const id = issued.accessToken.id
    expect((await request({ path: `/${id}`, method: 'PATCH', body: {
      permissions: ['capacity:read', 'tags:read'], description: 'Capacity integration', expectedRevision: 1,
    } })).status).toBe(200)
    expect((await request({ path: `/${id}/regenerate`, method: 'POST', body: { expectedRevision: 2 } })).status).toBe(200)

    const details = async (action: string) => (await pools.rw.query(
      'SELECT details FROM audit_events WHERE action = $1 AND resource_id = $2', [action, id])).rows[0].details
    expect(await details('access_token.create')).toEqual({
      target: { displayName: 'ML Tracking' },
      changes: [
        { field: 'name', label: '名前', before: null, after: 'ML Tracking' },
        { field: 'permissions', label: '許可する操作', before: null, after: ['capacity:read'] },
        { field: 'connections', label: '許可する接続', before: null, after: ['*'] },
        { field: 'status', label: '状態', before: null, after: 'active' },
      ],
    })
    expect(await details('access_token.update')).toEqual({
      target: { displayName: 'ML Tracking' },
      changes: [
        { field: 'description', label: '用途のメモ', before: null, after: 'Capacity integration' },
        { field: 'permissions', label: '許可する操作', before: ['capacity:read'], after: ['capacity:read', 'tags:read'] },
      ],
    })
    expect(await details('access_token.regenerate')).toEqual({
      target: { displayName: 'ML Tracking' },
      changes: [{ field: 'token', label: 'トークンの値', before: null, after: '再発行' }],
    })
  })

  // 接続を消したり名前を変えたりしても、許可していた接続が何だったか、監査から分かるようにする。
  it('監査の詳細の許可する接続には、記録する時点の接続の名前を添える', async () => {
    const connections = [['tokaudit01', 'Example storage'], ['tokaudit02', 'Example archive']]
    await pools.rw.query('DELETE FROM storage_connections WHERE id = ANY($1::text[])', [connections.map(([id]) => id)])
    for (const [id, name] of connections) {
      await pools.rw.query(`INSERT INTO storage_connections
        (id, name, endpoint, access_key_id_enc, secret_access_key_enc, access_key_id_masked)
        VALUES ($1, $2, 'https://example.test', 'fixture', 'fixture', 'masked')`, [id, name])
    }
    onTestFinished(() => pools.rw.query('DELETE FROM storage_connections WHERE id = ANY($1::text[])', [connections.map(([id]) => id)]))
    const issued = await issue({ connections: ['tokaudit01'] })
    await pools.rw.query(`UPDATE storage_connections SET name = 'Renamed storage' WHERE id = 'tokaudit01'`)
    expect((await request({ path: `/${issued.accessToken.id}`, method: 'PATCH', body: {
      connections: ['tokaudit01', 'tokaudit02'], expectedRevision: 1,
    } })).status).toBe(200)

    const connectionChange = async (action: string) => (await pools.rw.query<{ details: { changes: Array<{ field: string }> } }>(
      'SELECT details FROM audit_events WHERE action = $1 AND resource_id = $2', [action, issued.accessToken.id]))
      .rows[0].details.changes.find(change => change.field === 'connections')
    expect(await connectionChange('access_token.create')).toEqual({
      field: 'connections', label: '許可する接続', before: null, after: ['Example storage (tokaudit01)'],
    })
    expect(await connectionChange('access_token.update')).toEqual({
      field: 'connections', label: '許可する接続',
      before: ['Renamed storage (tokaudit01)'], after: ['Renamed storage (tokaudit01)', 'Example archive (tokaudit02)'],
    })
  })

  it('同じ内容の再保存ではrevisionと監査を増やさず、接続の重複も吸収する', async () => {
    const issued = await issue()
    const response = await request({ path: `/${issued.accessToken.id}`, method: 'PATCH', body: {
      name: 'ML Tracking', description: 'Training integration', permissions: ['capacity:read'],
      connections: ['*', '*'], status: 'active', expiresAt: null, expectedRevision: 1,
    } })
    expect(response.status).toBe(200)
    expect((await tokens.listTokens())[0].revision).toBe(1)
    expect((await pools.rw.query('SELECT id FROM audit_events')).rowCount).toBe(1)
    const update = await request({ path: `/${issued.accessToken.id}`, method: 'PATCH', body: {
      description: 'Capacity integration', connections: ['*', '*'], expectedRevision: 1,
    } })
    expect(update.status).toBe(200)
    expect((await tokens.listTokens())[0]).toMatchObject({ description: 'Capacity integration', connections: ['*'] })
    expect((await tokens.listTokens())[0].revision).toBe(2)
  })

  it('保存に失敗すると認証情報・内部の持ち主・監査が残らない', async () => {
    const insertKey = keyRecords.insertServiceAccountKey
    const failure = vi.spyOn(keyRecords, 'insertServiceAccountKey').mockImplementation(async (database, input) => {
      await insertKey(database, input)
      throw new Error('fixture storage failure after inserting the credential')
    })
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    try {
      expect((await request({ method: 'POST', body: { name: 'failed', permissions: ['capacity:read'], connections: ['*'] } })).status).toBe(500)
      expect((await pools.rw.query('SELECT id FROM service_accounts')).rowCount).toBe(0)
      expect((await pools.rw.query('SELECT id FROM service_account_keys')).rowCount).toBe(0)
      expect((await pools.rw.query('SELECT id FROM audit_events')).rowCount).toBe(0)
    } finally {
      failure.mockRestore()
      log.mockRestore()
    }
  })
})
