import { describe, expect, it } from 'vitest'
import { CONNECTION_SETTINGS_FIXTURE, PRICING_FIXTURE } from './api/fixtures'
import { ALL_CAPABILITIES_ON } from './api/types'
import type { Connection } from './api/types'
import { buildConnectionsExport, readConnectionsExportEntries } from './connectionsExportFile'
import { planConnectionsImport, previewConnectionsImport } from './connectionsImport'
import { itemAt } from '../tests/itemAt'

const archive: Connection = {
  id: 'archive-id', name: 'archive', endpoint: 'https://s3.ap-northeast-1.amazonaws.com', region: 'ap-northeast-1',
  accessKeyIdMasked: 'AKIA…2345', forcePathStyle: false, listObjectsVersion: 'v2',
  capabilities: { ...ALL_CAPABILITIES_ON, download: false },
  ...CONNECTION_SETTINGS_FIXTURE,
  scanEnabled: false,
  scanPageSize: 250,
  capacityMetricsEnabled: false,
  listCacheTtlSec: 600,
  capacityTracking: { enabled: false, intervalSeconds: 43200 },
  pricing: {
    ...PRICING_FIXTURE,
    provider: 'aws', providerExplicit: true, storageClass: 'DEEP_ARCHIVE',
    readMbps: 120, writeMbps: 80, instability: 0.4, capacityBytes: 1024 ** 4, storagePerGbMonth: 0.001,
  },
  createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z', isDefault: false,
  visibility: { mode: 'public', allowedUsers: [] },
}

/** 書き出したファイルを、鍵を書き足して読み込み直す (別の環境へ移す手順)。 */
function exportedWithKeys(connections: Connection[]): unknown[] {
  const file = JSON.parse(JSON.stringify(buildConnectionsExport(connections))) as { connections: Array<Record<string, unknown>> }
  for (const entry of file.connections) Object.assign(entry, { accessKeyId: 'AKIA', secretAccessKey: 'sec' })
  return readConnectionsExportEntries(file)
}

describe('接続のエクスポートと取り込み', () => {
  it('書き出しに鍵は入らない', () => {
    const [entry] = buildConnectionsExport([archive]).connections
    expect(entry).toMatchObject({ accessKeyId: '', secretAccessKey: '' })
  })

  it('走査・計測・一覧キャッシュ・見積もりも書き出し、別の環境で同じ設定で作る', () => {
    const plan = planConnectionsImport({ entries: exportedWithKeys([archive]), existing: [], mode: 'append' })
    expect(plan.create).toEqual([expect.objectContaining({
      name: 'archive',
      capabilities: { ...ALL_CAPABILITIES_ON, download: false },
      scanEnabled: false,
      scanPageSize: 250,
      capacityMetricsEnabled: false,
      listCacheTtlSec: 600,
      capacityTracking: { enabled: false, intervalSeconds: 43200 },
      pricing: {
        provider: 'aws', storageClass: 'DEEP_ARCHIVE', readMbps: 120, writeMbps: 80, instability: 0.4,
        capacityBytes: 1024 ** 4, storagePerGbMonth: 0.001,
      },
    })])
  })

  it('自動判定のプロバイダは書き出さず、移した先で判定し直す', () => {
    const autoDetected = { ...archive, pricing: { ...archive.pricing, providerExplicit: false } }
    const entry = itemAt(buildConnectionsExport([autoDetected]).connections, 0)
    expect(entry.pricing?.provider).toBeNull()
  })

  it('接続のファイルでなければ読まない', () => {
    expect(() => readConnectionsExportEntries({ mado: 'tags', tags: [] })).toThrow('接続のエクスポートファイルではありません')
  })

  it('形の違う項目は理由をつけて外し、残りは取り込む', () => {
    const entries = [{ name: 'broken', endpoint: 'https://e', region: 'auto', listObjectsVersion: 'v3' }, ...exportedWithKeys([archive])]
    const plan = planConnectionsImport({ entries, existing: [], mode: 'append' })
    expect(plan.rejected).toEqual(['broken: 項目listObjectsVersionの値が正しくありません'])
    expect(plan.create.map(input => input.name)).toEqual(['archive'])
  })

  it('置き換えでも、ファイルに名前が載っている接続は取り込めない項目でも消さない', () => {
    const existing = [{ ...archive, id: 'kept-id', name: 'kept' }, { ...archive, id: 'gone-id', name: 'gone' }]
    const entries = [{ name: 'kept', endpoint: 'https://e', region: 'auto', listObjectsVersion: 'v3' }]
    const previews = previewConnectionsImport(entries, existing)
    expect(previews.replace.removed).toEqual(['gone'])
    expect(previews.append.removed).toEqual([])
  })
})
