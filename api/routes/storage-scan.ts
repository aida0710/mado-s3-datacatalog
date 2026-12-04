import type { Hono } from 'hono'
import type { JobStore } from '../lib/jobs.js'
import type { ConnectionConfig } from '../storage.js'
import { describeAuditActivity, markAuditNoChange } from '../lib/audit-activity.js'
import { storageLocationName } from '../lib/audit-targets.js'
import { apiError } from '../lib/api-error.js'

// 走査ジョブの投入 (spec: 2026-08-18-directory-scan-design.md)。
// 汎用の POST /jobs は作らない。任意の kind と payload を外から投げられる口は
// 権限の観点でも入力検証の観点でも面倒が多いので、種別ごとに専用の口を持つ。

export const SCAN_KIND = 'storage.scan'

/** 実行中の同一ディレクトリを 1 本に合流させるためのキー。 */
export function scanDedupKey(connectionId: string, bucket: string, prefix: string): string {
  return `${connectionId}\n${bucket}\n${prefix}`
}

export interface StorageScanDeps {
  store: JobStore
  /** 走査の可否は接続設定 (connection_settings の scan_enabled) で決まる。
   *  getConnectionConfig は S3Client と同じ 1 行にキャッシュされるので、
   *  投入のたびに DB を引かない。 */
  getConnectionConfig: (connectionId: string) => Promise<ConnectionConfig>
  /** 監査の対象に出す接続の名前 (lib/audit-targets.ts の readConnectionName)。 */
  readConnectionName: (connectionId: string) => Promise<string>
}

export function mountStorageScanRoutes(app: Hono, deps: StorageScanDeps): void {
  app.post('/storage/:connectionId/scan', async c => {
    const connectionId = c.req.param('connectionId')
    const bucket = c.req.query('bucket')
    if (!bucket) return c.json(apiError('invalid_request', 'bucket is required'), 400)
    const prefix = c.req.query('prefix') ?? ''

    // UI がボタンを隠していても共有 URL を直に叩けるので API 側でも止める。
    const config = await deps.getConnectionConfig(connectionId)
    if (!config.scanEnabled) {
      return c.json(apiError('scan_disabled', 'scanning is disabled for this connection'), 403)
    }

    const result = await deps.store.enqueueWithResult(
      SCAN_KIND,
      scanDedupKey(connectionId, bucket, prefix),
      { connectionId, bucket, prefix },
    )
    if (!result.created) markAuditNoChange(c)
    else {
      const connectionName = await deps.readConnectionName(connectionId)
      describeAuditActivity(c, { target: { displayName: storageLocationName({ connectionName, bucket, path: prefix }) } })
    }
    return c.json({ jobId: result.id })
  })
}
