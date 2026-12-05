import type { Context, Hono } from 'hono'
import type { JobStore } from '../lib/jobs.js'
import type { ConnectionConfig } from '../storage.js'
import { describeAuditActivity, markAuditNoChange } from '../lib/audit-activity.js'
import { storageLocationName } from '../lib/audit-targets.js'
import { SCAN_KIND } from './storage-scan.js'
import { PRICING_CATALOG_NAME, PRICING_REFRESH_KIND } from './pricing.js'
import { getRequestPrincipal } from '../lib/rbac.js'
import { coversAllConnections } from '../lib/access-token-authority.js'
import { apiError } from '../lib/api-error.js'

// ジョブの参照とキャンセル (spec: 2026-08-18-job-queue-design.md)。
// 投入は種別ごとのエンドポイントが行うので、ここには作らない。

export interface JobRoutesDeps {
  store: JobStore
  /** job payload の connectionId も接続ACLで隠す。 */
  canAccessConnection: (c: Context, connectionId: string) => Promise<boolean>
  /** 走査の結果にはサブディレクトリ名が入るので、接続の「一覧」の権限が無効なら見せない。 */
  getConnectionConfig: (connectionId: string) => Promise<ConnectionConfig>
  /** 監査の対象に出す接続の名前 (lib/audit-targets.ts の readConnectionName)。 */
  readConnectionName: (connectionId: string) => Promise<string>
}

function connectionIdOf(job: { payload?: unknown }): string | null {
  if (!job.payload || typeof job.payload !== 'object') return null
  const connectionId = (job.payload as Record<string, unknown>).connectionId
  return typeof connectionId === 'string' ? connectionId : null
}

/** 中止したジョブの監査に残す対象の名前。走査は場所、単価の更新は料金表の名前。 */
async function jobTargetName(job: { kind: string; payload?: unknown }, deps: JobRoutesDeps): Promise<string> {
  if (job.kind === PRICING_REFRESH_KIND) return PRICING_CATALOG_NAME
  const connectionId = connectionIdOf(job)
  const payload = job.payload as { bucket?: unknown; prefix?: unknown } | undefined
  if (job.kind !== SCAN_KIND || connectionId === null || typeof payload?.bucket !== 'string') return job.kind
  const path = typeof payload.prefix === 'string' ? payload.prefix : ''
  return storageLocationName({ connectionName: await deps.readConnectionName(connectionId), bucket: payload.bucket, path })
}

async function canReadJob(c: Context, job: { kind: string; payload?: unknown }, deps: JobRoutesDeps): Promise<boolean> {
  const principal = getRequestPrincipal(c)
  if (!principal) return false
  const connectionId = connectionIdOf(job)
  if (connectionId === null) {
    // 接続を持たないジョブは全体に関わるので、接続を限定したトークンには見せない。
    return coversAllConnections(principal)
  }
  if (!await deps.canAccessConnection(c, connectionId)) return false
  if (job.kind !== SCAN_KIND) return true
  // 削除された接続の走査結果も見せない。
  const config = await deps.getConnectionConfig(connectionId).catch(() => null)
  return config?.capabilities.list === true
}

export function mountJobRoutes(app: Hono, deps: JobRoutesDeps): void {
  // /jobs/latest は /jobs/:id より先に登録すること。
  // Hono は登録順に照合するので、逆にすると latest が :id に食われる。
  app.get('/jobs/latest', async c => {
    const kind = c.req.query('kind')
    const dedupKey = c.req.query('dedupKey')
    if (!kind || !dedupKey) return c.json(apiError('invalid_request', 'kind and dedupKey are required'), 400)
    // 実行中があればそれを返す。リロードした UI が走査中のジョブへ
    // 再接続できるようにするため (完了済みだけだと見失う)。
    // 最後が失敗なら失敗を返し、開き直した画面にも理由を出せるようにする。
    const job = await deps.store.activeOrLatestOutcome(kind, dedupKey)
    if (!job || !await canReadJob(c, job, deps)) return c.json(apiError('not_found', 'not found'), 404)
    return c.json(job)
  })

  app.get('/jobs/:id', async c => {
    const id = Number(c.req.param('id'))
    if (!Number.isInteger(id)) return c.json(apiError('invalid_request', 'invalid id'), 400)
    const job = await deps.store.get(id)
    if (!job || !await canReadJob(c, job, deps)) return c.json(apiError('not_found', 'not found'), 404)
    return c.json(job)
  })

  app.post('/jobs/:id/cancel', async c => {
    const id = Number(c.req.param('id'))
    if (!Number.isInteger(id)) return c.json(apiError('invalid_request', 'invalid id'), 400)
    const job = await deps.store.get(id)
    if (!job || !await canReadJob(c, job, deps)) return c.json(apiError('not_found', 'not found'), 404)
    if (!await deps.store.cancel(id)) markAuditNoChange(c)
    else describeAuditActivity(c, { target: { displayName: await jobTargetName(job, deps) } })
    return c.json({ ok: true })
  })
}
