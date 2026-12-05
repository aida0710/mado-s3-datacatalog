import { createTestAppWithPrincipal } from '../lib/test-fixtures/request-principal.js'
import { describe, expect, it, vi } from 'vitest'
import type { JobStore } from '../lib/jobs.js'
import type { ConnectionConfig } from '../storage.js'
import { mountJobRoutes } from './jobs.js'
import type { RequestPrincipal, AccessTokenPrincipal } from '../lib/auth-types.js'

function job(id: number, connectionId = 'restricted1') {
  return {
    id,
    kind: 'storage.scan',
    dedupKey: 'key',
    status: 'queued' as const,
    attempts: 0,
    payload: { connectionId },
    progress: null,
    result: null,
    error: null,
    createdAt: '2026-09-01T00:00:00.000Z',
    startedAt: null,
    finishedAt: null,
    heartbeatAt: null,
    cancelRequested: false,
  }
}

function fixture(canAccess: boolean, { listEnabled = true }: { listEnabled?: boolean } = {}) {
  const row = job(7)
  const store = {
    latestAny: vi.fn().mockResolvedValue(row),
    latestDone: vi.fn().mockResolvedValue(null),
    get: vi.fn().mockResolvedValue(row),
    cancel: vi.fn().mockResolvedValue(true),
  } as unknown as JobStore
  const app = createTestAppWithPrincipal()
  mountJobRoutes(app, {
    store,
    canAccessConnection: vi.fn().mockResolvedValue(canAccess),
    getConnectionConfig: vi.fn().mockResolvedValue({ capabilities: { list: listEnabled } } as ConnectionConfig),
    readConnectionName: vi.fn().mockResolvedValue('example-connection'),
  })
  return { app, store }
}

/** ジョブが 1 つも無いときの /jobs/latest の応答。 */
const NO_LATEST_JOBS = { active: null, latestDone: null, latestFailure: null }

describe('job routeの接続ホワイトリスト', () => {
  // latest はジョブが無いときと同じ応答にして、見せない接続に走査があるかを応答の違いで分からせない。
  it('非許可のjobは、latestではジョブが無いときと同じ応答にし、ID参照では404にする', async () => {
    const { app } = fixture(false)
    const latest = await app.request('/jobs/latest?kind=storage.scan&dedupKey=key')
    expect(latest.status).toBe(200)
    expect(await latest.json()).toEqual(NO_LATEST_JOBS)
    expect((await app.request('/jobs/7')).status).toBe(404)
  })

  it('非許可のjobがあるときのlatestの応答は、ジョブが無いときの応答と区別できない', async () => {
    const hidden = fixture(false)
    const none = fixture(true)
    vi.mocked(none.store.latestAny).mockResolvedValue(null)
    const query = '/jobs/latest?kind=storage.scan&dedupKey=key'
    const [hiddenResponse, noneResponse] = await Promise.all([hidden.app.request(query), none.app.request(query)])
    expect(hiddenResponse.status).toBe(noneResponse.status)
    expect(await hiddenResponse.text()).toBe(await noneResponse.text())
  })

  it('非許可のjobはキャンセルできない', async () => {
    const { app, store } = fixture(false)
    expect((await app.request('/jobs/7/cancel', { method: 'POST' })).status).toBe(404)
    expect(store.cancel).not.toHaveBeenCalled()
  })

  it('許可されたjobを参照すると内容が返る', async () => {
    const { app } = fixture(true)
    const res = await app.request('/jobs/7')
    expect(res.status).toBe(200)
    expect((await res.json() as { id: number }).id).toBe(7)
  })

  it('「一覧」を無効にした接続の走査結果は、サブディレクトリ名が入るので見せない', async () => {
    const { app } = fixture(true, { listEnabled: false })
    expect(await (await app.request('/jobs/latest?kind=storage.scan&dedupKey=key')).json()).toEqual(NO_LATEST_JOBS)
    expect((await app.request('/jobs/7')).status).toBe(404)
  })
})

describe('/jobs/latest', () => {
  const done = { ...job(5), status: 'done' as const, result: { objectCount: 1 }, finishedAt: '2026-09-01T01:00:00.000Z' }
  const failed = { ...job(6), status: 'error' as const, error: 'the scan stopped before counting any object', finishedAt: '2026-09-01T02:00:00.000Z' }
  const canceled = { ...job(7), status: 'canceled' as const, finishedAt: '2026-09-01T03:00:00.000Z' }

  async function latestOf(jobs: { latestAny: unknown; latestDone: unknown }) {
    const { app, store } = fixture(true)
    vi.mocked(store.latestAny).mockResolvedValue(jobs.latestAny as Awaited<ReturnType<JobStore['latestAny']>>)
    vi.mocked(store.latestDone).mockResolvedValue(jobs.latestDone as Awaited<ReturnType<JobStore['latestDone']>>)
    return app.request('/jobs/latest?kind=storage.scan&dedupKey=key')
  }

  // 再走査が失敗しても、前回の成功の結果を出したまま、失敗の理由を添えられるようにする。
  it('最後の成功のあとに失敗していれば、前回の成功と失敗を別々に返す', async () => {
    const res = await latestOf({ latestAny: failed, latestDone: done })
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ active: null, latestDone: { id: 5, status: 'done' }, latestFailure: { id: 6, error: failed.error } })
  })

  it('最後に投入したのが成功なら、失敗は返さない', async () => {
    expect(await (await latestOf({ latestAny: done, latestDone: done })).json())
      .toMatchObject({ active: null, latestDone: { id: 5 }, latestFailure: null })
  })

  // 画面でも、走査を始めた時点で前の失敗を消す。開き直しても同じ表示にする。
  it('走査し直している間は、実行中のジョブと前回の成功を返し、前の失敗は返さない', async () => {
    const running = { ...job(8), status: 'running' as const }
    expect(await (await latestOf({ latestAny: running, latestDone: done })).json())
      .toMatchObject({ active: { id: 8, status: 'running' }, latestDone: { id: 5 }, latestFailure: null })
  })

  it('失敗のあとに中止したら、前の失敗は返さない', async () => {
    expect(await (await latestOf({ latestAny: canceled, latestDone: done })).json())
      .toMatchObject({ active: null, latestDone: { id: 5 }, latestFailure: null })
  })

  // まだ走査していないディレクトリを開くたびに 404 (ブラウザのコンソールのエラー) にしない。
  it('最後の成功も失敗も実行中も無ければ、3 つとも null で返す', async () => {
    for (const jobs of [{ latestAny: canceled, latestDone: null }, { latestAny: null, latestDone: null }]) {
      const res = await latestOf(jobs)
      expect(res.status).toBe(200)
      expect(await res.json()).toEqual(NO_LATEST_JOBS)
    }
  })
})

describe('接続を持たないjob', () => {
  const token: Omit<AccessTokenPrincipal, 'connections'> = { kind: 'service_account', serviceAccountId: 'owner', serviceAccountName: 'Integration', keyId: 'key',
    keyName: 'Operator', tokenName: 'Operator', expiresAt: null, scopes: [],
    permissions: ['jobs:read', 'jobs:operate'] }

  function connectionlessFixture(principal: RequestPrincipal | null) {
    const row = { ...job(8), kind: 'pricing.refresh', payload: {} }
    const store = { get: vi.fn().mockResolvedValue(row), cancel: vi.fn().mockResolvedValue(true) } as unknown as JobStore
    const app = createTestAppWithPrincipal(principal)
    mountJobRoutes(app, {
      store, canAccessConnection: vi.fn().mockResolvedValue(true), getConnectionConfig: vi.fn(),
      readConnectionName: vi.fn().mockResolvedValue('example-connection'),
    })
    return { app, store }
  }

  it('認証主体がなければジョブを参照もキャンセルもできない', async () => {
    const { app, store } = connectionlessFixture(null)
    expect((await app.request('/jobs/8')).status).toBe(404)
    expect((await app.request('/jobs/8/cancel', { method: 'POST' })).status).toBe(404)
    expect(store.cancel).not.toHaveBeenCalled()
  })

  it('接続を限定したトークンには見せず、キャンセルもさせない', async () => {
    const { app, store } = connectionlessFixture({ ...token, connections: ['selected'] })
    expect((await app.request('/jobs/8')).status).toBe(404)
    expect((await app.request('/jobs/8/cancel', { method: 'POST' })).status).toBe(404)
    expect(store.cancel).not.toHaveBeenCalled()
  })

  it('全接続のトークンならジョブを参照できる', async () => {
    expect((await connectionlessFixture({ ...token, connections: ['*'] }).app.request('/jobs/8')).status).toBe(200)
  })
})
