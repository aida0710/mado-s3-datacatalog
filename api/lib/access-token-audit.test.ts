import { describe, expect, it } from 'vitest'
import { accessTokenChanges, tokenConnectionIds } from './access-token-audit.js'
import type { AccessToken } from './access-token-types.js'

function token(connections: string[]): AccessToken {
  return {
    id: '00000000-0000-4000-8000-000000000001', name: 'example-token', description: '', tokenPrefix: 'mado_dc_example',
    scopes: ['metrics:read'], permissions: ['capacity:read'], connections, status: 'active',
    createdAt: new Date('2026-09-01T00:00:00Z'), expiresAt: null, regeneratedAt: null, lastUsedAt: null, revision: 1,
  }
}

const NAMES = new Map([['example001', 'Example storage'], ['example002', 'Example archive']])

describe('アクセストークンの監査の詳細', () => {
  // ID だけだと、消した接続が何だったか、あとから分からない。
  it('許可する接続は「名前 (ID)」で残す', () => {
    expect(accessTokenChanges(token(['example001']), token(['example001', 'example002']), NAMES)).toEqual([{
      field: 'connections', label: '許可する接続',
      before: ['Example storage (example001)'], after: ['Example storage (example001)', 'Example archive (example002)'],
    }])
  })

  it('すべての接続 (*) はそのまま残し、名前の分からない接続は ID だけにする', () => {
    expect(accessTokenChanges(token(['example003']), token(['*']), NAMES)).toEqual([{
      field: 'connections', label: '許可する接続', before: ['example003'], after: ['*'],
    }])
  })

  it('許可する接続は ID で比べ、同じ接続なら名前に関係なく変わったことにしない', () => {
    expect(accessTokenChanges(token(['example001']), token(['example001']), new Map([['example001', 'Renamed storage']]))).toEqual([])
  })

  it('名前を引く接続は、前と後のどちらかにある接続で、すべての接続 (*) は含めない', () => {
    expect(tokenConnectionIds(token(['example001']), token(['example001', 'example002']), null)).toEqual(['example001', 'example002'])
    expect(tokenConnectionIds(token(['*']), null)).toEqual([])
  })
})
