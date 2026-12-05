import { describe, expect, it } from 'vitest'
import { AUDIT_CATEGORY_LABELS, formatAuditChangeValue } from './auditLabels'
import { setLocale } from './locale'

const tokenContext = { resourceType: 'access_token', connectionNames: new Map([['research', 'Research storage']]) }

describe('監査の詳細の値', () => {
  it('権限は、トークンの一覧と同じく機能ごとにまとめ、作成ダイアログの機能の順に並べる', () => {
    const value = ['tags:delete', 'capacity:read', 'tags:read', 'service_accounts:read', 'readmes:read']
    expect(formatAuditChangeValue({ ...tokenContext, field: 'permissions', value }))
      .toBe('README: 読み取り / Tags: 読み取り・削除 / Capacity: 読み取り / Access Tokens: 読み取り')
  })

  it('許可する接続は今の接続の名前で出し、消した接続は ID に「見つかりません」を添える', () => {
    expect(formatAuditChangeValue({ ...tokenContext, field: 'connections', value: ['research', 'removed-id'] }))
      .toBe('Research storage, removed-id（見つかりません）')
    expect(formatAuditChangeValue({ ...tokenContext, field: 'connections', value: ['*'] })).toBe('すべての接続を許可')
  })

  it('接続の一覧を読めないあいだは、接続を ID のまま出す', () => {
    expect(formatAuditChangeValue({ ...tokenContext, connectionNames: null, field: 'connections', value: ['research'] })).toBe('research')
  })

  it('「名前 (ID)」で残った接続は、今もあれば今の名前で、消していれば残っている名前に「見つかりません」を添えて出す', () => {
    const value = ['Old research name (research)', 'Archive storage (読み取りのみ) (removed-id)']
    expect(formatAuditChangeValue({ ...tokenContext, field: 'connections', value }))
      .toBe('Research storage, Archive storage (読み取りのみ)（見つかりません）')
    expect(formatAuditChangeValue({ ...tokenContext, connectionNames: null, field: 'connections', value }))
      .toBe('Old research name, Archive storage (読み取りのみ)')
  })
})

describe('監査の操作の種類', () => {
  it('Users と Account をまとめた種類は、表示言語の区切りでつなぐ', () => {
    expect(AUDIT_CATEGORY_LABELS.users).toBe('Users・Account')
    setLocale('en')
    expect(AUDIT_CATEGORY_LABELS.users).toBe('Users and Account')
  })
})
