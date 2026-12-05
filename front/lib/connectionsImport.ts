import { api } from './api/client'
import { ALL_CAPABILITIES_ON } from './api/types'
import type { Connection, ConnectionCreateInput } from './api/types'
import { ConnectionExportEntry } from './connectionsExportFile'
import { describeImportFailure, type ImportMode, type ImportPreview, type ImportPreviews, type ImportSummary } from './jsonFile'
import { translate } from '../i18n/translate'

// 接続のエクスポートファイルを取り込む計画と、その実行。
// 取り込み方法のダイアログに出す件数と、実際に取り込む内容は、同じ計画から作る。

/** ファイルの接続の項目を、どう扱うかに分けたもの。 */
export interface ConnectionsImportPlan {
  create: ConnectionCreateInput[]
  /** 同じ名前の接続が既にあるので何もしない。同じ名前が並ぶと Storage の接続の切り替えで見分けがつかないため。 */
  skipped: string[]
  /** 置き換えで消す接続 (ファイルに名前が無いもの)。 */
  remove: Connection[]
  /** ファイルの中身が足りず取り込めないもの。「名前: 理由」の形。 */
  rejected: string[]
}

/** 項目の名前。名前が文字列でなければ、何件目かで呼ぶ。 */
function entryLabel(raw: unknown, index: number): string {
  const name = (raw as { name?: unknown } | null)?.name
  return typeof name === 'string' && name !== '' ? name : translate('connectionsImport.entryNumber', { value0: index + 1 })
}

function toCreateInput(entry: ConnectionExportEntry): ConnectionCreateInput {
  const capabilities = { ...ALL_CAPABILITIES_ON, ...entry.capabilities }
  // 壊れたファイルで「編集だけ有効」が来ると API が 400 を返すので先に整える。
  if (!capabilities.readmeRead) capabilities.readmeWrite = false
  return {
    name: entry.name,
    endpoint: entry.endpoint,
    region: entry.region,
    accessKeyId: entry.accessKeyId,
    secretAccessKey: entry.secretAccessKey,
    forcePathStyle: entry.forcePathStyle,
    listObjectsVersion: entry.listObjectsVersion,
    capabilities,
    visibility: entry.visibility
      ? { mode: entry.visibility.mode, allowedUserIds: [...new Set(entry.visibility.allowedUserIds)].sort() }
      : { mode: 'public', allowedUserIds: [] },
    scanEnabled: entry.scanEnabled,
    scanPageSize: entry.scanPageSize,
    capacityMetricsEnabled: entry.capacityMetricsEnabled,
    listCacheTtlSec: entry.listCacheTtlSec,
    capacityTracking: entry.capacityTracking,
    pricing: entry.pricing,
  }
}

/** ファイルの項目と今の接続から、取り込み方法に応じた計画を立てる。 */
export function planConnectionsImport(
  { entries, existing, mode }: { entries: unknown[]; existing: Connection[]; mode: ImportMode },
): ConnectionsImportPlan {
  // 置き換えでも、ファイルに名前が載っている接続は (取り込めない項目でも) 消さない。
  const namesInFile = new Set(entries.map(raw => (raw as { name?: unknown } | null)?.name).filter(name => typeof name === 'string'))
  const remove = mode === 'replace' ? existing.filter(connection => !namesInFile.has(connection.name)) : []
  const remaining = new Set(existing.filter(connection => !remove.includes(connection)).map(connection => connection.name))

  const plan: ConnectionsImportPlan = { create: [], skipped: [], remove, rejected: [] }
  entries.forEach((raw, index) => {
    const parsed = ConnectionExportEntry.safeParse(raw)
    if (!parsed.success) {
      const fields = [...new Set(parsed.error.issues.map(issue => issue.path.join('.')))].join(', ')
      plan.rejected.push(translate('connectionsImport.entryHasInvalidFields', { value0: entryLabel(raw, index), value1: fields }))
      return
    }
    const entry = parsed.data
    if (remaining.has(entry.name)) {
      plan.skipped.push(entry.name)
      return
    }
    // 鍵はエクスポートに入らないので、書き足さずに取り込むと空のまま。API の min(1) で弾かれる前に理由を出す。
    if (!entry.accessKeyId || !entry.secretAccessKey) {
      plan.rejected.push(translate('connectionsImport.keysAreMissing', { value0: entry.name }))
      return
    }
    remaining.add(entry.name)
    plan.create.push(toCreateInput(entry))
  })
  return plan
}

function toPreview(plan: ConnectionsImportPlan): ImportPreview {
  return {
    added: plan.create.map(input => input.name),
    skipped: plan.skipped,
    removed: plan.remove.map(connection => connection.name),
  }
}

/** 取り込み方法のダイアログに出す、方法ごとの行き先。 */
export function previewConnectionsImport(entries: unknown[], existing: Connection[]): ImportPreviews {
  const append = planConnectionsImport({ entries, existing, mode: 'append' })
  const replace = planConnectionsImport({ entries, existing, mode: 'replace' })
  // 置き換えで消すのはファイルに名前の無い接続だけで、ファイルの項目の扱いはどちらの方法でも同じ。
  return { append: toPreview(append), replace: toPreview(replace), rejected: append.rejected }
}

/** 計画どおりに消して作る。1 件ずつ API を呼び、失敗しても残りを続けて、件数をまとめる。 */
export async function runConnectionsImport(plan: ConnectionsImportPlan): Promise<ImportSummary> {
  const summary: ImportSummary = { added: 0, skipped: plan.skipped.length, removed: 0, failed: [...plan.rejected] }
  // 置き換え = 同期。ファイルに無い接続を消す。ファイルに載っている接続は作り直さないので、
  // その README・お気に入り・タグの割り当てはそのまま残る。
  for (const connection of plan.remove) {
    try {
      await api.deleteConnection(connection.id)
      summary.removed = (summary.removed ?? 0) + 1
    } catch (error) {
      summary.failed.push(describeImportFailure(connection.name, error))
    }
  }
  for (const input of plan.create) {
    try {
      await api.createConnection(input)
      summary.added++
    } catch (error) {
      summary.failed.push(describeImportFailure(input.name, error))
    }
  }
  return summary
}
