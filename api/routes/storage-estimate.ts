import type { Hono } from 'hono'
import { z } from 'zod'
import type { Pools } from '../db.js'
import type { JobStore } from '../lib/jobs.js'
import { CONNECTION_SETTINGS_SUBQUERY } from '../storage.js'
import { effectiveRates, settingsToProfile } from '../lib/pricing.js'
import { visibleConnectionIds } from '../lib/connection-access.js'
import type { PricingStore } from '../lib/pricing-store.js'
import { estimateTransfer, type Endpoint } from '../lib/transfer-estimate.js'
import { SCAN_KIND, scanDedupKey } from './storage-scan.js'
import {
  PRICING_REFRESH_DEDUP_KEY, PRICING_REFRESH_KIND,
  isStale, readRefreshDays, shouldAutoRefresh,
} from './pricing.js'
import { apiError } from '../lib/api-error.js'

// 転送先ごとの費用・所要時間の見積もり
// (spec: 2026-08-22-transfer-estimate-design.md)。
//
// S3 を一切叩かない。DB に残っている走査結果と接続設定だけから計算する。
// そのため接続ごとの権限ガードも通さない (lib/storage-capability-routes.ts の対応表に載せない) —
// list 権限すら不要で、権限を全部落とした接続でも見積もりの候補にはなる。

// 走査結果のうち見積もりが使うのは件数・合計と、途中までの集計か。内訳 (children / extensions) は
// 読まないので、形の検証も最小限にする。
const ScanShape = z.object({
  objectCount: z.number().nonnegative(),
  totalBytes: z.number().nonnegative(),
  partial: z.boolean(),
})

interface ConnRow {
  id: string
  name: string
  endpoint: string
  region: string
  settings: Record<string, string>
}

const SELECT_CONNS = `
  SELECT c.id, c.name, c.endpoint, c.region,
         ${CONNECTION_SETTINGS_SUBQUERY}
    FROM storage_connections c
   ORDER BY c.name`

/** 直近の定期計測でバケットの一覧を取れなかった接続。一覧の失敗は定期計測だけが残している。 */
async function listingFailedConnectionIds(pools: Pools): Promise<Set<string>> {
  const result = await pools.ro.query<{ connection_id: string }>(
    `SELECT connection_id FROM storage_capacity_settings WHERE last_status = 'error'`,
  )
  return new Set(result.rows.map(row => row.connection_id))
}

export interface StorageEstimateDeps {
  pools: Pools
  store: JobStore
  pricing: PricingStore
  /** 「今日」。カタログの鮮度判定に使う。テストから差し替えられるようにする。 */
  now?: () => Date
}

export function mountStorageEstimateRoutes(app: Hono, deps: StorageEstimateDeps): void {
  const now = deps.now ?? (() => new Date())

  app.get('/storage/:connectionId/estimate', async c => {
    const connectionId = c.req.param('connectionId')
    const bucket = c.req.query('bucket')
    if (!bucket) return c.json(apiError('invalid_request', 'bucket is required'), 400)
    const prefix = c.req.query('prefix') ?? ''

    // 走査は投げ直さない。重い操作を暗黙に起動しないという走査仕様の方針を
    // 踏襲し、無ければ 409 を返して UI に「先に走査して」と言わせる。
    const job = await deps.store.latestDone(SCAN_KIND, scanDedupKey(connectionId, bucket, prefix))
    if (!job) {
      return c.json(apiError('directory_not_scanned', 'this directory has not been scanned yet'), 409)
    }
    const scan = ScanShape.safeParse(job.result)
    if (!scan.success) {
      return c.json(apiError('scan_result_unreadable', 'could not read the scan results; scan again'), 409)
    }

    const visible = await visibleConnectionIds(deps.pools.ro, c)
    const allRows = (await deps.pools.ro.query<ConnRow>(SELECT_CONNS)).rows
    const rows = allRows.filter(row => visible === null || visible.has(row.id))
    const sourceRow = rows.find(r => r.id === connectionId)
    if (!sourceRow) return c.json(apiError('not_found', 'connection not found'), 404)

    const snapshot = await deps.pricing.get()
    const catalog = snapshot.catalog

    const sourceProfile = settingsToProfile(sourceRow, sourceRow.settings)
    const source: Endpoint = { profile: sourceProfile, rates: effectiveRates(sourceProfile, catalog) }

    // 移動元自身も候補に残す。接続はストレージクラスを 1 つしか持たないので、
    // 今のまま置いた場合の月額として、ほかの移動先と比べる基準になる。
    const failingConnectionIds = await listingFailedConnectionIds(deps.pools)
    const candidates = rows.map(row => {
      const profile = settingsToProfile(row, row.settings)
      return {
        ...estimateTransfer({
          scan: scan.data,
          source,
          destination: { profile, rates: effectiveRates(profile, catalog) },
        }),
        listingFailed: failingConnectionIds.has(row.id),
      }
    })

    const refreshDays = await readRefreshDays(deps.pools)
    const stale = isStale(snapshot, refreshDays, now())

    // 古ければ取り直しをジョブに投げる。**取得の完了は待たない** — 今回は
    // この単価のまま返し、更新は次回から効く (stale-while-revalidate)。
    // 外部 HTTP 2 往復を見積もりの応答時間に載せないため。料金改定は
    // 年 1〜2 回なので、1 回分古い単価で出しても桁は変わらない。
    if (stale && await shouldAutoRefresh(deps.store, refreshDays, now())) {
      // 投入自体は INSERT 1 本 (取得を待つわけではない) なので await してよい。
      // 失敗しても見積もりは返す — 単価の更新は見積もりの前提ではない。
      try {
        await deps.store.enqueue(PRICING_REFRESH_KIND, PRICING_REFRESH_DEDUP_KEY, {})
      } catch (e) {
        console.error(JSON.stringify({ ev: 'pricing.autorefresh.failed', error: String(e) }))
      }
    }

    return c.json({
      source: {
        connectionId: sourceProfile.connectionId,
        name: sourceProfile.name,
        provider: sourceProfile.provider,
        storageClass: sourceProfile.storageClass,
        storageClassLabel: source.rates.storageClassLabel,
      },
      scan: {
        objectCount: scan.data.objectCount,
        totalBytes: scan.data.totalBytes,
        // 途中までの集計なら、費用も所要時間も実際より少なく出る。画面はこれを見て断りを出す。
        partial: scan.data.partial,
        scannedAt: job.finishedAt,
      },
      catalog: {
        asOf: catalog.asOf,
        awsPublishedAt: catalog.awsPublishedAt,
        /** 'bundled' = まだ取得できていない (同梱の値で計算している)。 */
        source: snapshot.source,
        fetchedAt: snapshot.fetchedAt,
        stale,
        /** 取得しても更新されない値 (最小保存期間・Wasabi など) の出所。
         *  取得日が新しい = 全部新しい、と読み違えさせないために返す。 */
        manualFacts: catalog.manualFacts,
      },
      candidates,
    })
  })
}
