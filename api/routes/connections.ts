import type { Hono } from 'hono'
import { z } from 'zod'
import { describeAuditActivity, markAuditNoChange } from '../lib/audit-activity.js'
import { nanoid } from 'nanoid'
import type { Pools } from '../db.js'
import type { CryptoModule } from '../crypto.js'
import { managesConnections, visibleConnectionIds } from '../lib/connection-access.js'
import { getRequestPrincipal } from '../lib/rbac.js'
import { principalUserId } from '../lib/principal-actor.js'
import {
  CONNECTION_SETTINGS_SUBQUERY,
  settingsToCapabilities,
  settingsToScanEnabled,
  settingsToScanPageSize,
  settingsToCapacityMetricsEnabled,
  settingsToListCacheTtlSec,
  type Capabilities,
} from '../storage.js'
import { PRICING_SETTING_KEYS as PK, effectiveRates, settingsToProfile } from '../lib/pricing.js'
import {
  allowedUsersExist,
  deleteSettings,
  replaceAllowedUsers,
  upsertCapabilities,
  upsertCapacitySettings,
  upsertSettings,
} from '../lib/connection-settings-store.js'
import { PricingPatch, splitPricingPatch } from '../lib/connection-pricing-patch.js'
import { CAPACITY_INTERVALS } from '../lib/capacity-store.js'
import { isAllowedEndpoint } from '../lib/endpoint-policy.js'
import { apiError, invalidRequest } from '../lib/api-error.js'
import { checkConnection } from '../lib/connection-check.js'
import type { ApiErrorBody } from '../shared/api-error-codes.js'

// ルート単位のRBACは internal-app.ts で適用する。接続一覧はさらにここでユーザー別に
// 絞り込み、非許可の接続は存在自体を返さない。
// 認証情報は MDC_STORAGE_SECRET_KEY で保存時に暗号化されるため、
// 不正な作成/更新が既存のキーを漏洩させることはない。
export interface ConnectionsDeps {
  pools: Pools
  crypto: CryptoModule
  invalidate: (id: string) => void
}

// URL として読めないときは、そこで止めてアドレスの検査の文を重ねない
// (スキームを書き忘れただけなのに loopback と言われると、何を直すか分からない)。
const endpointSchema = z.url({
  protocol: /^https?$/,
  abort: true,
  error: 'endpoint must be a URL that starts with http:// or https://',
}).max(512).refine(isAllowedEndpoint, {
  message: 'endpoint must not point to loopback, link-local, or unspecified addresses',
})

// listObjectsVersion: 'v2' は AWS S3 / Cloudflare R2 / MinIO 等の新しい実装向け。
// 'v1' は 一部の S3 互換実装のように
// V2 を理解しない (= ?start-after= を無視して毎回先頭ページを返す) サーバ向け。
const ListObjectsVersionEnum = z.enum(['v1', 'v2'])

// 接続ごとの権限 (storage.ts の Capabilities と 1:1)。
// 新規接続はすべての操作を有効にする。
// 落とすのは「Deep Archive なのでダウンロードさせたくない」等の例外運用のとき。
const CapabilitiesBody = z.object({
  list:             z.boolean().default(true),
  preview:          z.boolean().default(true),
  download:         z.boolean().default(true),
  archive:          z.boolean().default(true),
  audioInfo:        z.boolean().default(true),
  audioSpectrogram: z.boolean().default(true),
  readmeRead:       z.boolean().default(true),
  readmeWrite:      z.boolean().default(true),
})

// 更新は差分。送られたキーだけ書き換える (UI がトグル 1 個だけ送れるように)。
const CapabilitiesPatch = CapabilitiesBody.partial()

const VisibilityMode = z.enum(['public', 'whitelist'])
const AllowedUserIds = z.array(z.string().uuid()).max(256)
  .transform(ids => [...new Set(ids)].sort())
const VisibilityCreate = z.object({
  mode: VisibilityMode.default('public'),
  allowedUserIds: AllowedUserIds.default([]),
}).prefault({})
const VisibilityPatch = z.object({
  mode: VisibilityMode.optional(),
  allowedUserIds: AllowedUserIds.optional(),
}).strict()

const CapacityTrackingPatch = z.object({
  enabled: z.boolean(),
  intervalSeconds: z.number().int()
    .refine(value => CAPACITY_INTERVALS.includes(value as typeof CAPACITY_INTERVALS[number])),
}).strict()

const ScanPageSize = z.union([z.literal(100), z.literal(250), z.literal(500), z.literal(1000)])
const ListCacheTtlSec = z.number().int().positive()

export const ConnectionCreateBody = z.object({
  name: z.string().min(1).max(64),
  endpoint: endpointSchema,
  region: z.string().min(1).max(64).default('auto'),
  accessKeyId: z.string().min(1).max(256),
  secretAccessKey: z.string().min(1).max(256),
  forcePathStyle: z.boolean().default(true),
  listObjectsVersion: ListObjectsVersionEnum.default('v2'),
  // prefault: 入力側の既定。`capabilities` 自体が省略されたら `{}` を通し、
  // 各キーの .default(true) を効かせる (.default は出力側の型を要求するため使えない)。
  capabilities: CapabilitiesBody.prefault({}),
  visibility: VisibilityCreate,
  // 走査・計測・見積もりも編集と同じ項目を作成時に決められる。省いた項目は既定のまま。
  scanEnabled: z.boolean().default(true),
  scanPageSize: ScanPageSize.optional(),
  capacityMetricsEnabled: z.boolean().default(true),
  listCacheTtlSec: ListCacheTtlSec.optional(),
  capacityTracking: CapacityTrackingPatch.optional(),
  pricing: PricingPatch.optional(),
})

export const ConnectionUpdateBody = z.object({
  name: z.string().min(1).max(64).optional(),
  endpoint: endpointSchema.optional(),
  region: z.string().min(1).max(64).optional(),
  accessKeyId: z.string().min(1).max(256).optional(),
  secretAccessKey: z.string().min(1).max(256).optional(),
  forcePathStyle: z.boolean().optional(),
  listObjectsVersion: ListObjectsVersionEnum.optional(),
  capabilities: CapabilitiesPatch.optional(),
  // 走査の可否と一覧キャッシュ TTL も connection_settings 側 (capabilities と同じ)。
  scanEnabled: z.boolean().optional(),
  scanPageSize: ScanPageSize.optional(),
  capacityMetricsEnabled: z.boolean().optional(),
  listCacheTtlSec: ListCacheTtlSec.optional(),
  capacityTracking: CapacityTrackingPatch.optional(),
  pricing: PricingPatch.optional(),
  visibility: VisibilityPatch.optional(),
  // デフォルトから外す。デフォルトにするのはほかの接続の行も変えるので、
  // 全接続を扱える権限が要る PUT /connections/:id/default で行う。
  isDefault: z.literal(false).optional(),
})

export const ConnectionCheckBody = z.object({
  // 編集中の接続。鍵を省くと、この接続に保存してある鍵で試す。
  connectionId: z.string().min(1).optional(),
  endpoint: endpointSchema,
  region: z.string().min(1).max(64),
  accessKeyId: z.string().min(1).max(256).optional(),
  secretAccessKey: z.string().min(1).max(256).optional(),
  forcePathStyle: z.boolean(),
}).refine(
  body => body.connectionId !== undefined || (body.accessKeyId !== undefined && body.secretAccessKey !== undefined),
  { message: 'accessKeyId and secretAccessKey are required unless connectionId is given' },
)

/** README の編集は読み込みが前提。読み込みを切った接続で編集だけ許すと、画面に出せない。 */
function readmeCapabilityConflict(capabilities: Pick<Capabilities, 'readmeRead' | 'readmeWrite'>): ApiErrorBody | null {
  if (capabilities.readmeWrite && !capabilities.readmeRead) {
    return apiError('readme_read_required', 'README editing requires README reading')
  }
  return null
}

/** 容量の定期計測は、走査とバケットのメトリクス集計を許可した接続でだけ動かせる。 */
function capacityTrackingConflict(settings: {
  capacityTrackingEnabled: boolean
  scanEnabled: boolean
  capacityMetricsEnabled: boolean
}): ApiErrorBody | null {
  if (!settings.capacityTrackingEnabled) return null
  if (!settings.scanEnabled) {
    return apiError('scheduled_capacity_requires_scan', 'scheduled capacity measurements require directory scanning')
  }
  if (!settings.capacityMetricsEnabled) {
    return apiError('scheduled_capacity_requires_metrics', 'scheduled capacity measurements require bucket metrics')
  }
  return null
}

/** 走査の可否・ページサイズ・メトリクス集計・一覧キャッシュを connection_settings の行にする。送られた項目だけ。 */
function behaviorSettingEntries(settings: {
  scanEnabled?: boolean
  scanPageSize?: number
  capacityMetricsEnabled?: boolean
  listCacheTtlSec?: number
}): Array<readonly [string, string]> {
  // key は名前空間を持たない (cap.* は権限専用の接頭辞なので、こちらは素の名前で置く)。
  const entries: Array<readonly [string, string]> = []
  if (settings.scanEnabled !== undefined) entries.push(['scan_enabled', String(settings.scanEnabled)])
  if (settings.scanPageSize !== undefined) entries.push(['scan_page_size', String(settings.scanPageSize)])
  if (settings.capacityMetricsEnabled !== undefined) {
    entries.push(['capacity_metrics_enabled', String(settings.capacityMetricsEnabled)])
  }
  if (settings.listCacheTtlSec !== undefined) entries.push(['list_cache_ttl_sec', String(settings.listCacheTtlSec)])
  return entries
}

interface AllowedUserRow {
  id: string
  displayName: string
  username: string | null
  email: string | null
  status: 'active' | 'disabled'
}

interface ConnectionRow {
  id: string
  name: string
  endpoint: string
  region: string
  access_key_id_masked: string
  access_key_id_enc: string
  secret_access_key_enc: string
  force_path_style: boolean
  list_objects_version: 'v1' | 'v2'
  is_default: boolean
  visibility_mode: 'public' | 'whitelist'
  created_at: Date
  updated_at: Date
  settings: Record<string, string>
  capacity_tracking: { enabled: boolean; intervalSeconds: number }
  allowed_users: AllowedUserRow[]
}

// 接続 1 件を返すための SELECT。connection_settings は別テーブルなので、
// RETURNING では取れず必ずこの SELECT を経由する (書き込み後も同じトランザクション内で読み直す)。
// エイリアスは `c` 固定 — CONNECTION_SETTINGS_SUBQUERY が `c.id` を参照する。
const SELECT_CONN =
  `SELECT c.id, c.name, c.endpoint, c.region, c.access_key_id_masked,
          c.access_key_id_enc, c.secret_access_key_enc,
          c.force_path_style, c.list_objects_version, c.is_default,
          c.visibility_mode,
          c.created_at, c.updated_at,
          ${CONNECTION_SETTINGS_SUBQUERY},
          COALESCE((
            SELECT jsonb_build_object(
              'enabled', capacity.enabled,
              'intervalSeconds', capacity.interval_seconds
            ) FROM storage_capacity_settings capacity
             WHERE capacity.connection_id = c.id
          ), '{"enabled":false,"intervalSeconds":86400}'::jsonb) AS capacity_tracking,
          COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
              'id', allowed_user.id,
              'displayName', allowed_user.display_name,
              'username', allowed_user.username,
              'email', allowed_user.email,
              'status', allowed_user.status
            ) ORDER BY lower(allowed_user.display_name), allowed_user.id)
              FROM connection_user_allowlist allowed
              JOIN auth_users allowed_user ON allowed_user.id = allowed.user_id
             WHERE allowed.connection_id = c.id
               AND allowed_user.deleted_at IS NULL
          ), '[]'::jsonb) AS allowed_users
     FROM storage_connections c`

/**
 * 接続を応答の形にする。showsManagementDetails が false (接続を管理できない人) のときは、
 * 許可したユーザーの一覧とアクセスキーの伏せ字を返さない。どちらも管理のための情報で、
 * 伏せ字でもキーの先頭と末尾が見えるため。
 */
function toMasked(row: ConnectionRow, showsManagementDetails = true) {
  // 見積もりプロファイルは「設定 + 推定 + 既定」を畳んだ実効値を返す。
  // 何が明示設定で何が既定かは providerExplicit と各 override の null で分かる。
  const profile = settingsToProfile(row, row.settings)
  const rates = effectiveRates(profile)

  return {
    id: row.id,
    name: row.name,
    endpoint: row.endpoint,
    region: row.region,
    accessKeyIdMasked: showsManagementDetails ? row.access_key_id_masked : null,
    forcePathStyle: row.force_path_style,
    listObjectsVersion: row.list_objects_version,
    isDefault: row.is_default,
    visibility: {
      mode: row.visibility_mode,
      allowedUsers: showsManagementDetails ? row.allowed_users : [],
    },
    capabilities: settingsToCapabilities(row.settings),
    scanEnabled: settingsToScanEnabled(row.settings),
    scanPageSize: settingsToScanPageSize(row.settings),
    capacityMetricsEnabled: settingsToCapacityMetricsEnabled(row.settings),
    listCacheTtlSec: settingsToListCacheTtlSec(row.settings),
    capacityTracking: row.capacity_tracking,
    pricing: {
      provider: profile.provider,
      /** false = エンドポイントからの推定。UI で「自動判定」と出すため。 */
      providerExplicit: row.settings[PK.provider] !== undefined,
      region: profile.region,
      storageClass: profile.storageClass,
      storageClassLabel: rates.storageClassLabel,
      /** カタログで単価を引けたか。false は「0 だが無料ではない」。 */
      ratesResolved: rates.ratesResolved,
      readMbps: profile.readMbps,
      writeMbps: profile.writeMbps,
      parallelism: profile.parallelism,
      requestOverheadMs: profile.requestOverheadMs,
      instability: profile.instability,
      capacityBytes: profile.capacityBytes,
      // 手動上書き。null = カタログに従う。
      storagePerGbMonth: profile.overrides.storagePerGbMonth,
      egressPerGb: profile.overrides.egressPerGb,
      putPer1000: profile.overrides.putPer1000,
      getPer1000: profile.overrides.getPer1000,
      // 上書きを適用した後の実効単価。設定画面に「今いくらで計算されるか」を出す。
      effective: {
        storagePerGbMonth: rates.storageTiers[0]?.usd ?? null,
        egressPerGb: rates.egressTiers[0]?.usd ?? null,
        putPer1000: rates.putPer1000,
        getPer1000: rates.getPer1000,
        retrievalPerGb: rates.retrievalPerGb,
        minDurationDays: rates.minDurationDays,
        minBillableBytes: rates.minBillableBytes,
        perObjectOverheadBytes: rates.perObjectOverheadBytes,
        /** 単価の出所。'manual' は「更新しても変わらない」ことを UI に出すため。 */
        storageRateSource: rates.storageRateSource,
      },
    },
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  }
}

/** storage_connections.name の unique 制約違反。作成・更新のどちらでも 409 にする。 */
function isDuplicateNameError(e: unknown): boolean {
  const message = (e as Error).message
  return message.includes('storage_connections_name_key') || message.includes('duplicate key')
}

export function mountConnectionsRoutes(app: Hono, deps: ConnectionsDeps): void {
  app.get('/connections', async c => {
    const visible = await visibleConnectionIds(deps.pools.ro, c)
    const showsManagementDetails = managesConnections(c)
    // 大文字・小文字を分けずに並べる (分けると、小文字で始まる名前が大文字の後ろにまとまって探しにくい)。
    const r = await deps.pools.ro.query<ConnectionRow>(
      `${SELECT_CONN} ORDER BY lower(c.name), c.name`,
    )
    return c.json(r.rows
      .filter(row => visible === null || visible.has(row.id))
      .map(row => toMasked(row, showsManagementDetails)))
  })

  app.get('/connections/access-users', async c => {
    const result = await deps.pools.ro.query<{
      id: string
      display_name: string
      username: string | null
      email: string | null
      status: 'active' | 'disabled'
    }>(
      `SELECT id, display_name, username, email, status
         FROM auth_users
        WHERE deleted_at IS NULL
        ORDER BY lower(display_name), id`,
    )
    return c.json({ users: result.rows.map(user => ({
      id: user.id,
      displayName: user.display_name,
      username: user.username,
      email: user.email,
      status: user.status,
    })) })
  })

  app.post('/connections', async c => {
    const parsed = ConnectionCreateBody.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return c.json(invalidRequest(parsed.error), 400)
    const {
      name, endpoint, region, accessKeyId, secretAccessKey, forcePathStyle,
      listObjectsVersion, capabilities, visibility,
      scanEnabled, scanPageSize, capacityMetricsEnabled, listCacheTtlSec, capacityTracking, pricing,
    } = parsed.data
    const conflict = readmeCapabilityConflict(capabilities) ?? capacityTrackingConflict({
      capacityTrackingEnabled: capacityTracking?.enabled ?? false, scanEnabled, capacityMetricsEnabled,
    })
    if (conflict) return c.json(conflict, 400)
    const id = nanoid(10)
    // 設定だけ欠けた接続が見えないよう、接続行と設定をまとめて確定する。
    const client = await deps.pools.rw.connect()
    try {
      await client.query('BEGIN')
      await client.query(
        `INSERT INTO storage_connections
           (id, name, endpoint, region, access_key_id_enc, secret_access_key_enc,
            access_key_id_masked, force_path_style, list_objects_version, visibility_mode)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [
          id, name, endpoint, region,
          deps.crypto.encrypt(accessKeyId),
          deps.crypto.encrypt(secretAccessKey),
          deps.crypto.mask(accessKeyId),
          forcePathStyle,
          listObjectsVersion,
          visibility.mode,
        ],
      )
      if (!await allowedUsersExist(client, visibility.allowedUserIds)) {
        await client.query('ROLLBACK')
        return c.json(apiError('unknown_allowlist_users', 'the allowlist contains users that do not exist'), 400)
      }
      await upsertCapabilities(client, id, capabilities)
      // 見積もりの null (既定に戻す) は、新しい接続では消す行が無いので書かないだけでよい。
      await upsertSettings(client, id, [
        ...behaviorSettingEntries({ scanEnabled, scanPageSize, capacityMetricsEnabled, listCacheTtlSec }),
        ...(pricing ? splitPricingPatch(pricing).upserts : []),
      ])
      // 定期計測を止めたままなら行を作らない (行が無いのが既定の「計測しない」)。
      if (capacityTracking?.enabled) {
        await upsertCapacitySettings(client, id, capacityTracking, principalUserId(getRequestPrincipal(c)))
      }
      await replaceAllowedUsers(
        client, id, visibility.allowedUserIds, principalUserId(getRequestPrincipal(c)),
      )
      const r = await client.query<ConnectionRow>(`${SELECT_CONN} WHERE c.id = $1`, [id])
      await client.query('COMMIT')
      describeAuditActivity(c, { target: { displayName: name } })
      return c.json(toMasked(r.rows[0]))
    } catch (e) {
      await client.query('ROLLBACK')
      if (isDuplicateNameError(e)) return c.json(apiError('already_exists', 'name already exists'), 409)
      throw e
    } finally {
      client.release()
    }
  })

  // 保存する前に、入力した値で ListBuckets を 1 回試す。何も書き込まない。
  app.post('/connections/check', async c => {
    const parsed = ConnectionCheckBody.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return c.json(invalidRequest(parsed.error), 400)
    const { connectionId, endpoint, region, forcePathStyle } = parsed.data
    let { accessKeyId, secretAccessKey } = parsed.data
    if (accessKeyId === undefined || secretAccessKey === undefined) {
      // 編集画面で鍵を空のまま (= 変えない) にしたときは、保存してある鍵で試す。
      const stored = await deps.pools.ro.query<Pick<ConnectionRow, 'access_key_id_enc' | 'secret_access_key_enc'>>(
        'SELECT access_key_id_enc, secret_access_key_enc FROM storage_connections WHERE id = $1', [connectionId],
      )
      if (!stored.rows[0]) return c.json(apiError('not_found', 'connection not found'), 404)
      accessKeyId ??= deps.crypto.decrypt(stored.rows[0].access_key_id_enc)
      secretAccessKey ??= deps.crypto.decrypt(stored.rows[0].secret_access_key_enc)
    }
    return c.json(await checkConnection({ endpoint, region, accessKeyId, secretAccessKey, forcePathStyle }))
  })

  // デフォルト接続の切り替え。トランザクションで「全解除 → 対象を設定」し、
  // 部分ユニークインデックス (storage_connections_default) が 1 件以下を保証する。
  app.put('/connections/:id/default', async c => {
    const id = c.req.param('id')
    const client = await deps.pools.rw.connect()
    try {
      await client.query('BEGIN')
      // 並行 PUT を直列化する (spec: 後勝ちで直列化)。read committed では
      // 全解除 UPDATE が並行コミットされた新デフォルト行を見えないため、
      // ロック無しだと部分ユニークインデックス違反で 500 になりうる。
      await client.query("SELECT pg_advisory_xact_lock(hashtext('storage_connections_default'))")
      const current = await client.query<{ is_default: boolean; name: string }>(
        'SELECT is_default, name FROM storage_connections WHERE id = $1 FOR UPDATE', [id],
      )
      if (!current.rows[0]) {
        await client.query('ROLLBACK')
        return c.json(apiError('not_found', 'connection not found'), 404)
      }
      if (current.rows[0].is_default) {
        await client.query('COMMIT')
        markAuditNoChange(c)
        return c.json({ ok: true })
      }
      await client.query('UPDATE storage_connections SET is_default = false WHERE is_default')
      await client.query('UPDATE storage_connections SET is_default = true WHERE id = $1', [id])
      await client.query('COMMIT')
      describeAuditActivity(c, { target: { displayName: current.rows[0].name } })
    } catch (e) {
      await client.query('ROLLBACK')
      throw e
    } finally {
      client.release()
    }
    return c.json({ ok: true })
  })

  app.put('/connections/:id', async c => {
    const id = c.req.param('id')
    const parsed = ConnectionUpdateBody.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return c.json(invalidRequest(parsed.error), 400)
    const u = parsed.data

    // 指定されたフィールドのみで動的な SET 句を構築する。
    const sets: string[] = []
    const values: unknown[] = []
    let i = 1
    if (u.name !== undefined)            { sets.push(`name = $${i++}`);                  values.push(u.name) }
    if (u.endpoint !== undefined)        { sets.push(`endpoint = $${i++}`);              values.push(u.endpoint) }
    if (u.region !== undefined)          { sets.push(`region = $${i++}`);                values.push(u.region) }
    if (u.forcePathStyle !== undefined)  { sets.push(`force_path_style = $${i++}`);      values.push(u.forcePathStyle) }
    if (u.listObjectsVersion !== undefined) {
      sets.push(`list_objects_version = $${i++}`)
      values.push(u.listObjectsVersion)
    }
    if (u.visibility?.mode !== undefined) {
      sets.push(`visibility_mode = $${i++}`)
      values.push(u.visibility.mode)
    }
    if (u.isDefault === false) sets.push('is_default = false')
    if (u.accessKeyId !== undefined) {
      sets.push(`access_key_id_enc = $${i++}`);    values.push(deps.crypto.encrypt(u.accessKeyId))
      sets.push(`access_key_id_masked = $${i++}`); values.push(deps.crypto.mask(u.accessKeyId))
    }
    if (u.secretAccessKey !== undefined) {
      sets.push(`secret_access_key_enc = $${i++}`); values.push(deps.crypto.encrypt(u.secretAccessKey))
    }
    // capabilities は connection_settings 側 (別テーブル) なので SET 句には入らない。
    const caps = u.capabilities ?? {}
    const capKeys = (Object.keys(caps) as Array<keyof Capabilities>)
      .filter(k => caps[k] !== undefined)

    // 走査可否と一覧キャッシュ TTL も同じテーブル。
    const extraSettings = behaviorSettingEntries(u)

    // 見積もりプロファイルも同じテーブル。こちらは null で「既定に戻す」= 行を
    // 消す操作があるので、書き込みと削除に振り分ける。
    const pricing = u.pricing
      ? splitPricingPatch(u.pricing)
      : { upserts: [], deletes: [] as string[] }
    extraSettings.push(...pricing.upserts)
    const allowedUserIds = u.visibility?.allowedUserIds

    if (sets.length === 0 && capKeys.length === 0 && extraSettings.length === 0
        && pricing.deletes.length === 0 && allowedUserIds === undefined
        && u.capacityTracking === undefined) {
      // 更新するフィールドがない — 現在の行をそのまま返す。
      const r = await deps.pools.ro.query<ConnectionRow>(
        `${SELECT_CONN} WHERE c.id = $1`, [id],
      )
      if (!r.rows[0]) return c.json(apiError('not_found', 'not found'), 404)
      markAuditNoChange(c)
      return c.json(toMasked(r.rows[0]))
    }

    // 接続行と権限で 2 テーブルに書くので 1 トランザクションにまとめる。
    const client = await deps.pools.rw.connect()
    try {
      await client.query('BEGIN')

      // 実変更の有無を、同じtransactionで対象行をlockした状態で判定する。
      // これにより同値PUTを記録せず、並行更新を古いreadで取り落とさない。
      const cur = await client.query<ConnectionRow>(
        `${SELECT_CONN} WHERE c.id = $1 FOR UPDATE OF c`, [id],
      )
      if (!cur.rows[0]) {
        await client.query('ROLLBACK')
        return c.json(apiError('not_found', 'not found'), 404)
      }
      const current = cur.rows[0]
      const currentCaps = settingsToCapabilities(current.settings)
      const conflict = readmeCapabilityConflict({
        readmeRead: caps.readmeRead ?? currentCaps.readmeRead,
        readmeWrite: caps.readmeWrite ?? currentCaps.readmeWrite,
      }) ?? capacityTrackingConflict({
        capacityTrackingEnabled: u.capacityTracking?.enabled ?? current.capacity_tracking.enabled,
        scanEnabled: u.scanEnabled ?? settingsToScanEnabled(current.settings),
        capacityMetricsEnabled: u.capacityMetricsEnabled ?? settingsToCapacityMetricsEnabled(current.settings),
      })
      if (conflict) {
        await client.query('ROLLBACK')
        return c.json(conflict, 400)
      }
      const currentAllowedUserIds = current.allowed_users.map(user => user.id).sort()
      const allowedUsersChanged = allowedUserIds !== undefined
        && (allowedUserIds.length !== currentAllowedUserIds.length
          || allowedUserIds.some((userId, index) => userId !== currentAllowedUserIds[index]))
      if (allowedUsersChanged && !await allowedUsersExist(client, allowedUserIds!)) {
        await client.query('ROLLBACK')
        return c.json(apiError('unknown_allowlist_users', 'the allowlist contains users that do not exist'), 400)
      }
      const credentialsChanged = (u.accessKeyId !== undefined
          && u.accessKeyId !== deps.crypto.decrypt(current.access_key_id_enc))
        || (u.secretAccessKey !== undefined
          && u.secretAccessKey !== deps.crypto.decrypt(current.secret_access_key_enc))
      const rowChanged = credentialsChanged
        || (u.name !== undefined && u.name !== current.name)
        || (u.endpoint !== undefined && u.endpoint !== current.endpoint)
        || (u.region !== undefined && u.region !== current.region)
        || (u.forcePathStyle !== undefined && u.forcePathStyle !== current.force_path_style)
        || (u.listObjectsVersion !== undefined && u.listObjectsVersion !== current.list_objects_version)
        || (u.visibility?.mode !== undefined && u.visibility.mode !== current.visibility_mode)
        || (u.isDefault === false && current.is_default)
      const capsChanged = capKeys.some(key => caps[key] !== currentCaps[key])
      const settingsChanged = extraSettings.some(([key, value]) => current.settings[key] !== value)
        || pricing.deletes.some(key => current.settings[key] !== undefined)
      const capacityChanged = u.capacityTracking !== undefined
        && (u.capacityTracking.enabled !== current.capacity_tracking.enabled
          || u.capacityTracking.intervalSeconds !== current.capacity_tracking.intervalSeconds)
      if (!rowChanged && !capsChanged && !settingsChanged && !allowedUsersChanged && !capacityChanged) {
        await client.query('COMMIT')
        markAuditNoChange(c)
        return c.json(toMasked(current))
      }

      if (sets.length > 0) {
        values.push(id)
        const r = await client.query(
          `UPDATE storage_connections SET ${sets.join(', ')} WHERE id = $${i}`,
          values,
        )
        if (r.rowCount === 0) {
          await client.query('ROLLBACK')
          return c.json(apiError('not_found', 'not found'), 404)
        }
      }
      await upsertCapabilities(client, id, caps)
      await upsertSettings(client, id, extraSettings)
      await deleteSettings(client, id, pricing.deletes)
      if (capacityChanged) {
        await upsertCapacitySettings(
          client, id, u.capacityTracking!, principalUserId(getRequestPrincipal(c)),
        )
      }
      if (allowedUsersChanged) {
        await replaceAllowedUsers(
          client, id, allowedUserIds!, principalUserId(getRequestPrincipal(c)),
        )
        // allowlistだけを変更した場合も接続の更新日時を進める。
        if (sets.length === 0) {
          await client.query('UPDATE storage_connections SET updated_at = now() WHERE id = $1', [id])
        }
      }
      if (capacityChanged && sets.length === 0 && !allowedUsersChanged) {
        await client.query('UPDATE storage_connections SET updated_at = now() WHERE id = $1', [id])
      }

      const r = await client.query<ConnectionRow>(`${SELECT_CONN} WHERE c.id = $1`, [id])
      await client.query('COMMIT')
      // 権限だけを変えた場合も storage factory のキャッシュを捨てる
      // (キャッシュは S3Client と ConnectionConfig を同じ entry に持っているため)。
      deps.invalidate(id)
      // 名前を変えたときは前の名前も残す。変える前の記録は前の名前で出るので、同じ接続だと結び付けられるようにする。
      describeAuditActivity(c, {
        target: { displayName: r.rows[0].name },
        ...(r.rows[0].name !== current.name
          ? { changes: [{ field: 'name', label: '名前', before: current.name, after: r.rows[0].name }] }
          : {}),
      })
      return c.json(toMasked(r.rows[0]))
    } catch (e) {
      await client.query('ROLLBACK')
      if (isDuplicateNameError(e)) return c.json(apiError('already_exists', 'name already exists'), 409)
      throw e
    } finally {
      client.release()
    }
  })

  app.delete('/connections/:id', async c => {
    const id = c.req.param('id')
    // 消したあとは名前を引けないので、消した行の名前を監査に残す。
    const r = await deps.pools.rw.query<{ name: string }>(
      `DELETE FROM storage_connections WHERE id = $1 RETURNING name`, [id],
    )
    if (!r.rows[0]) return c.json(apiError('not_found', 'not found'), 404)
    deps.invalidate(id)
    describeAuditActivity(c, { target: { displayName: r.rows[0].name } })
    return c.json({ ok: true })
  })
}
