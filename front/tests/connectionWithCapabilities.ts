import { CONNECTION_SETTINGS_FIXTURE, PRICING_FIXTURE } from '../lib/api/fixtures'
import { ALL_CAPABILITIES_ON, type Capabilities, type Connection } from '../lib/api/types'

/** 権限だけを変えた接続。ConnectionContext に入れて、プレビューの出し分けを試すのに使う。 */
export function connectionWithCapabilities(id: string, capabilities: Partial<Capabilities>): Connection {
  return {
    id, name: 'primary', endpoint: 'https://s3.example.com/', region: 'auto',
    accessKeyIdMasked: 'AKIA…2345', forcePathStyle: true, listObjectsVersion: 'v2',
    capabilities: { ...ALL_CAPABILITIES_ON, ...capabilities },
    createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z', isDefault: false,
    visibility: { mode: 'public', allowedUsers: [] },
    ...CONNECTION_SETTINGS_FIXTURE,
    scanEnabled: true, listCacheTtlSec: 86400,
    pricing: PRICING_FIXTURE,
  }
}
