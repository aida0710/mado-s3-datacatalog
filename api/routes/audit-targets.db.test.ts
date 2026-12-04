import { GetObjectCommand, NoSuchKey, PutObjectCommand, S3Client } from '@aws-sdk/client-s3'
import { mockClient } from 'aws-sdk-client-mock'
import { Hono } from 'hono'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { closePools, createPools } from '../db.js'
import { createCrypto } from '../crypto.js'
import { createAuditWriter } from '../lib/audit.js'
import { auditActivity } from '../lib/audit-activity.js'
import { readConnectionName } from '../lib/audit-targets.js'
import { createUserStore } from '../lib/auth-user-store.js'
import type { CapacityStore } from '../lib/capacity-store.js'
import { createJobStore } from '../lib/jobs.js'
import type { PricingStore } from '../lib/pricing-store.js'
import { setSessionPrincipal } from '../lib/rbac.js'
import type { ResponseCache } from '../lib/storage-cache.js'
import type { ConnectionConfig } from '../storage.js'
import { mountConnectionsRoutes } from './connections.js'
import { mountJobRoutes } from './jobs.js'
import { mountPricingRoutes } from './pricing.js'
import { mountStorageCapacityRoutes } from './storage-capacity.js'
import { mountStorageFavoritesRoutes } from './storage-favorites.js'
import { mountStorageReadmeRoutes } from './storage-readme.js'
import { mountStorageScanRoutes } from './storage-scan.js'
import { mountStorageTagsRoutes } from './storage-tags.js'

// 共通の監査 (auditActivity) が成功として残す記録に、各 route が対象の名前と変わった値を添えるかを、
// 実際の DB の audit_events で確かめる。

const RW = process.env.MDC_TEST_DATABASE_URL
  ?? 'postgres://dashboard_rw:CHANGEME@localhost:5432/dashboard_test'
const pools = createPools({ rw: RW, ro: RW.replace('dashboard_rw', 'dashboard_ro') })
const users = createUserStore(pools.rw)
const jobs = createJobStore(pools)
const storageMock = mockClient(S3Client)
const storage = new S3Client({})
const connectionConfig = {
  scanEnabled: true, capacityMetricsEnabled: true, capabilities: { list: true },
} as ConnectionConfig
const passthroughCache: ResponseCache = {
  get: async () => null, set: async () => null, invalidateScope: async () => {}, invalidateConnection: async () => {},
}
const capacityStore = {
  scanActivity: async () => ({ jobs: [] }), syncBuckets: async () => {}, attachJob: async () => {},
} as unknown as CapacityStore
const connectionName = (connectionId: string) => readConnectionName(pools.ro, connectionId)

let app: Hono

beforeEach(async () => {
  storageMock.reset()
  await pools.rw.query('TRUNCATE audit_events, auth_users, storage_connections, storage_tags, jobs CASCADE')
  const admin = await users.createUser({ displayName: 'Admin', username: 'admin', roles: ['admin'] })
  app = new Hono()
  app.use('*', async (c, next) => {
    setSessionPrincipal(c, { kind: 'user', sessionId: 'fixture', user: admin })
    await next()
  })
  app.use('*', auditActivity(createAuditWriter(pools.rw)))
  mountConnectionsRoutes(app, { pools, crypto: createCrypto('a'.repeat(64)), invalidate: () => {} })
  mountStorageTagsRoutes(app, { pools })
  mountStorageFavoritesRoutes(app, { pools })
  mountStorageReadmeRoutes(app, { getStorage: async () => storage, pools, cache: passthroughCache })
  mountStorageScanRoutes(app, { store: jobs, getConnectionConfig: async () => connectionConfig, readConnectionName: connectionName })
  mountStorageCapacityRoutes(app, {
    store: capacityStore, jobs, getConnectionConfig: async () => connectionConfig,
    listBuckets: async () => ['example-bucket'], readConnectionName: connectionName,
  })
  mountJobRoutes(app, {
    store: jobs, canAccessConnection: async () => true, getConnectionConfig: async () => connectionConfig,
    readConnectionName: connectionName,
  })
  mountPricingRoutes(app, { pools, store: jobs, pricing: {} as PricingStore })
})
afterAll(() => closePools(pools))

async function send(method: string, path: string, body?: unknown): Promise<Response> {
  const response = await app.request(path, {
    method,
    ...(body === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  })
  expect(response.status, `${method} ${path}`).toBe(200)
  return response
}

async function createConnection(name: string): Promise<string> {
  const response = await send('POST', '/connections', {
    name, endpoint: 'https://s3.example.com', region: 'us-east-1',
    accessKeyId: 'AKIAEXAMPLE', secretAccessKey: 'example-secret', forcePathStyle: true,
  })
  return ((await response.json()) as { id: string }).id
}

/** 成功として残った記録の、操作・対象の名前・変わった値。 */
async function auditRecords() {
  const r = await pools.ro.query<{ action: string; details: { target?: { displayName: string }; changes?: unknown[] } }>(
    `SELECT action, details FROM audit_events WHERE outcome = 'success' ORDER BY id`,
  )
  return r.rows.map(row => ({ action: row.action, target: row.details.target?.displayName, changes: row.details.changes }))
}

describe('監査の対象の名前', () => {
  it('接続の追加・名前の変更・既定にする・削除に、接続の名前を残し、消したあとも名前で読める', async () => {
    const id = await createConnection('Research storage')
    await send('PUT', `/connections/${id}`, { name: 'Archive storage' })
    await send('PUT', `/connections/${id}/default`)
    await send('DELETE', `/connections/${id}`)

    expect(await auditRecords()).toEqual([
      { action: 'connection.create', target: 'Research storage', changes: undefined },
      {
        action: 'connection.update', target: 'Archive storage',
        changes: [{ field: 'name', label: '名前', before: 'Research storage', after: 'Archive storage' }],
      },
      { action: 'connection.default.set', target: 'Archive storage', changes: undefined },
      { action: 'connection.delete', target: 'Archive storage', changes: undefined },
    ])
  })

  it('タグの作成・変更・削除にタグの名前を、変更には前後の値を残す', async () => {
    const created = await send('POST', '/tags', { name: 'reviewed', color: '#112233' })
    const { id } = (await created.json()) as { id: string }
    await send('PUT', `/tags/${id}`, { name: 'approved', color: '#445566' })
    await send('DELETE', `/tags/${id}`)

    expect(await auditRecords()).toEqual([
      { action: 'tag.create', target: 'reviewed', changes: undefined },
      {
        action: 'tag.update', target: 'approved',
        changes: [
          { field: 'name', label: '名前', before: 'reviewed', after: 'approved' },
          { field: 'color', label: '色', before: '#112233', after: '#445566' },
        ],
      },
      { action: 'tag.delete', target: 'approved', changes: undefined },
    ])
  })

  it('タグの付け外しは、対象を接続の名前つきの場所にし、どのタグかを前後の値で残す', async () => {
    const connectionId = await createConnection('Research storage')
    const created = await send('POST', '/tags', { name: 'reviewed', color: '#112233' })
    const { id: tagId } = (await created.json()) as { id: string }
    await pools.rw.query('DELETE FROM audit_events')
    const assignment = { bucket: 'example-bucket', kind: 'prefix', path: 'raw/', tagId }
    await send('PUT', `/storage/${connectionId}/tags`, assignment)
    await send('DELETE', `/storage/${connectionId}/tags`, assignment)

    expect(await auditRecords()).toEqual([
      {
        action: 'storage.tag.assign', target: 'Research storage: s3://example-bucket/raw/',
        changes: [{ field: 'tag', label: 'タグ', before: null, after: 'reviewed' }],
      },
      {
        action: 'storage.tag.remove', target: 'Research storage: s3://example-bucket/raw/',
        changes: [{ field: 'tag', label: 'タグ', before: 'reviewed', after: null }],
      },
    ])
  })

  it('お気に入り・README・走査・容量の計測・ジョブの中止・単価の更新に、場所や名前を残す', async () => {
    const connectionId = await createConnection('Research storage')
    await pools.rw.query('DELETE FROM audit_events')
    storageMock.on(GetObjectCommand).rejects(new NoSuchKey({ message: 'missing', $metadata: { httpStatusCode: 404 } }))
    storageMock.on(PutObjectCommand).resolves({})

    await send('PUT', `/storage/${connectionId}/favorites/example-bucket`)
    await send('DELETE', `/storage/${connectionId}/favorites/example-bucket`)
    await send('PUT', `/storage/${connectionId}/readme`, { bucket: 'example-bucket', prefix: 'raw/', body: '# Raw\n' })
    const scan = await send('POST', `/storage/${connectionId}/scan?bucket=example-bucket&prefix=raw/`)
    const { jobId } = (await scan.json()) as { jobId: number }
    await send('POST', `/jobs/${jobId}/cancel`)
    await send('POST', `/storage/${connectionId}/capacity/scan`)
    await send('POST', '/pricing/refresh')

    expect(await auditRecords()).toEqual([
      { action: 'storage.favorite.add', target: 'Research storage: s3://example-bucket/', changes: undefined },
      { action: 'storage.favorite.remove', target: 'Research storage: s3://example-bucket/', changes: undefined },
      {
        action: 'storage.readme.update', target: 'Research storage: s3://example-bucket/raw/README.md',
        changes: [{ field: 'sizeBytes', label: 'サイズ (バイト)', before: null, after: 6 }],
      },
      { action: 'storage.scan.start', target: 'Research storage: s3://example-bucket/raw/', changes: undefined },
      { action: 'job.cancel', target: 'Research storage: s3://example-bucket/raw/', changes: undefined },
      { action: 'storage.capacity.scan.start', target: 'Research storage', changes: undefined },
      { action: 'pricing.refresh', target: 'AWS', changes: undefined },
    ])
  })
})
