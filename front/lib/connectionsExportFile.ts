import { z } from 'zod'
import { Capabilities, ListObjectsVersion, Provider, StorageClassKey } from './api/types'
import type { Connection } from './api/types'
import { translate } from '../i18n/translate'

// 接続のエクスポートファイルの形式。
//
// アクセスキー / シークレットキーは暗号化して保存され、API は平文を返さない
// (accessKeyIdMasked しか出てこない)。したがって「秘密を伏せる」というより
// 「そもそも取り出せない」ので、両方とも空にして雛形として出す。
// 取り込む側でファイルに書き足してもらう。
//
// 走査・計測・一覧キャッシュ・見積もりは省いてよい項目として足したので、版は 2 のまま
// (省いたファイルは、取り込むと API の既定で作る)。

const ScanPageSize = z.union([z.literal(100), z.literal(250), z.literal(500), z.literal(1000)])

/** ファイルの接続 1 件。省いた項目は既定 (Path-style あり・ListObjects v2・全員に公開・全操作を許可) で作る。 */
export const ConnectionExportEntry = z.object({
  name: z.string().min(1),
  endpoint: z.string().min(1),
  region: z.string().min(1),
  accessKeyId: z.string().default(''),
  secretAccessKey: z.string().default(''),
  forcePathStyle: z.boolean().default(true),
  listObjectsVersion: ListObjectsVersion.default('v2'),
  capabilities: Capabilities.partial().optional(),
  // ホワイトリストを公開接続として復元する fail-open を防ぐため、公開範囲も持ち回す。
  visibility: z.object({
    mode: z.enum(['public', 'whitelist']),
    allowedUserIds: z.array(z.string()),
  }).optional(),
  scanEnabled: z.boolean().optional(),
  scanPageSize: ScanPageSize.optional(),
  capacityMetricsEnabled: z.boolean().optional(),
  listCacheTtlSec: z.number().int().positive().optional(),
  capacityTracking: z.object({ enabled: z.boolean(), intervalSeconds: z.number().int().positive() }).optional(),
  pricing: z.object({
    provider: Provider.nullable().optional(),
    storageClass: StorageClassKey.nullable().optional(),
    readMbps: z.number().positive().nullable().optional(),
    writeMbps: z.number().positive().nullable().optional(),
    instability: z.number().min(0).nullable().optional(),
    capacityBytes: z.number().positive().nullable().optional(),
    storagePerGbMonth: z.number().min(0).nullable().optional(),
  }).optional(),
})
export type ConnectionExportEntry = z.infer<typeof ConnectionExportEntry>

/**
 * ファイル全体。接続は 1 件ずつ確かめ、形の違う項目があっても残りは取り込めるよう、ここでは中身を見ない。
 * 版は見ない (項目を足すときは省いてよい項目にして、版を上げずに済ませている)。
 */
const ConnectionsExportEnvelope = z.object({
  mado: z.literal('connections'),
  connections: z.array(z.unknown()),
})

export interface ConnectionsExport {
  mado: 'connections'
  version: 2
  connections: ConnectionExportEntry[]
}

/** 一覧の接続を、取り込み直せる形に書き出す。 */
export function buildConnectionsExport(connections: Connection[]): ConnectionsExport {
  return {
    mado: 'connections',
    version: 2,
    connections: connections.map(connection => ({
      name: connection.name,
      endpoint: connection.endpoint,
      region: connection.region,
      // 平文を取り出せないので雛形として空で出す (上のコメント参照)。
      accessKeyId: '',
      secretAccessKey: '',
      forcePathStyle: connection.forcePathStyle,
      listObjectsVersion: connection.listObjectsVersion,
      capabilities: connection.capabilities,
      visibility: {
        mode: connection.visibility.mode,
        allowedUserIds: connection.visibility.allowedUsers.map(user => user.id).sort(),
      },
      scanEnabled: connection.scanEnabled,
      scanPageSize: connection.scanPageSize,
      capacityMetricsEnabled: connection.capacityMetricsEnabled,
      listCacheTtlSec: connection.listCacheTtlSec,
      capacityTracking: connection.capacityTracking,
      pricing: {
        // 自動判定のプロバイダは書き出さない。移した先のエンドポイントで判定し直す。
        provider: connection.pricing.providerExplicit ? connection.pricing.provider : null,
        storageClass: connection.pricing.storageClass,
        readMbps: connection.pricing.readMbps,
        writeMbps: connection.pricing.writeMbps,
        instability: connection.pricing.instability,
        capacityBytes: connection.pricing.capacityBytes,
        storagePerGbMonth: connection.pricing.storagePerGbMonth,
      },
    })),
  }
}

/** 読み込んだ JSON が接続のエクスポートファイルか確かめ、接続の項目を返す。違えば Error を投げる。 */
export function readConnectionsExportEntries(data: unknown): unknown[] {
  const parsed = ConnectionsExportEnvelope.safeParse(data)
  if (!parsed.success) throw new Error(translate('connectionsExportFile.thisIsNotAMadoConnectionExportFile'))
  return parsed.data.connections
}
