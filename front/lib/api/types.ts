import { z } from 'zod'
import type { Capabilities, ListObjectsVersion, Provider, StorageClassKey } from '../../../api/shared/schemas/connections'

// 応答のスキーマは API と共有する (api/shared/schemas)。ここは画面だけが使う型と値。
export * from '../../../api/shared/schemas/storage'
export * from '../../../api/shared/schemas/capacity'
export * from '../../../api/shared/schemas/markdown-documents'
export * from '../../../api/shared/schemas/connections'
export * from '../../../api/shared/schemas/connection-check'
export * from '../../../api/shared/schemas/tags'
export * from '../../../api/shared/schemas/settings'
export * from '../../../api/shared/schemas/jobs'
export * from '../../../api/shared/schemas/estimate'
export { OkResult } from '../../../api/shared/schemas/system'

export const TarPreview = z.object({
  entries: z.array(z.object({
    name: z.string(),
    size: z.number(),
    type: z.string(),
  })),
  truncated: z.boolean(),
  hasMore: z.boolean(),
  offset: z.number(),
  limit: z.number(),
})

/** 全許可 — 新規接続の初期値であり、既定値そのもの
 *  (API 側も connection_settings に行が無ければ全許可を返す)。 */
export const ALL_CAPABILITIES_ON: Capabilities = {
  list: true, preview: true, download: true, archive: true,
  audioInfo: true, audioSpectrogram: true, readmeRead: true, readmeWrite: true,
}

/** 走査・計測・一覧キャッシュの設定。作成と更新で同じ項目を送る。 */
export interface ConnectionBehaviorInput {
  scanEnabled?: boolean
  scanPageSize?: 100 | 250 | 500 | 1000
  capacityMetricsEnabled?: boolean
  listCacheTtlSec?: number
  capacityTracking?: { enabled: boolean; intervalSeconds: number }
}

// フォームが POST /api/internal/connections に送信するデータ。
// シークレット/アクセスキーは平文で LAN 上の HTTP(S) で送信される。
// 走査・計測・見積もりは省くと API の既定になる。
export interface ConnectionCreateInput extends ConnectionBehaviorInput {
  name: string
  endpoint: string
  region: string
  accessKeyId: string
  secretAccessKey: string
  forcePathStyle: boolean
  listObjectsVersion: ListObjectsVersion
  capabilities: Capabilities
  visibility?: { mode: 'public' | 'whitelist'; allowedUserIds: string[] }
  pricing?: ConnectionPricingInput
}

// PUT /api/internal/connections/:id — 部分更新。認証情報フィールドを省略すると既存の値が保持される。
// capabilities も差分 — 変えたキーだけ送る。
export interface ConnectionUpdateInput extends ConnectionBehaviorInput {
  name?: string
  endpoint?: string
  region?: string
  accessKeyId?: string
  secretAccessKey?: string
  forcePathStyle?: boolean
  listObjectsVersion?: ListObjectsVersion
  capabilities?: Partial<Capabilities>
  visibility?: { mode?: 'public' | 'whitelist'; allowedUserIds?: string[] }
  /** 見積もり設定の差分。**null = 既定に戻す** (設定行を消す)、
   *  未指定 = 触らない。プロバイダの既定が「エンドポイントから推定」なので
   *  この区別が要る。 */
  pricing?: ConnectionPricingInput
  /** デフォルトから外す。デフォルトにするのは setDefaultConnection。 */
  isDefault?: false
}

// POST /api/internal/connections/check — 保存前の値で ListBuckets を試す。
// connectionId を渡して鍵を省くと、その接続に保存してある鍵で試す。
export interface ConnectionCheckInput {
  connectionId?: string
  endpoint: string
  region: string
  accessKeyId?: string
  secretAccessKey?: string
  forcePathStyle: boolean
}

export interface ConnectionPricingInput {
  provider?: Provider | null
  region?: string | null
  storageClass?: StorageClassKey | null
  readMbps?: number | null
  writeMbps?: number | null
  parallelism?: number | null
  requestOverheadMs?: number | null
  instability?: number | null
  capacityBytes?: number | null
  storagePerGbMonth?: number | null
  egressPerGb?: number | null
  putPer1000?: number | null
  getPer1000?: number | null
}

export interface TagCreateInput { name: string; color: string }
export interface TagUpdateInput { name?: string; color?: string }
