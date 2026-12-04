import { CONNECTION_SETTINGS_FIXTURE, PRICING_FIXTURE } from '../lib/api/fixtures'
import { ALL_CAPABILITIES_ON, type Connection } from '../lib/api/types'

/**
 * ConnectionContext に入れる接続。StoragePage の中で描く画面 (README の編集など) のテストで使う。
 * 名前は画面のパンくずに出るので、例の名前にしている。
 */
export function connectionFixture(id: string): Connection {
  return {
    id,
    name: 'lab-storage',
    endpoint: 'https://example.com',
    region: 'auto',
    accessKeyIdMasked: '****',
    forcePathStyle: true,
    listObjectsVersion: 'v2',
    capabilities: ALL_CAPABILITIES_ON,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    isDefault: false,
    visibility: { mode: 'public', allowedUsers: [] },
    ...CONNECTION_SETTINGS_FIXTURE,
    scanEnabled: true,
    listCacheTtlSec: 86400,
    pricing: PRICING_FIXTURE,
  }
}
