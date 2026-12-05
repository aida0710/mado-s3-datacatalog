import { describe, expect, it } from 'vitest'
import { userHasPermission } from './user-permissions.js'

// API の検査 (auth-types の hasPermission) と画面の出し分け (front の useHasPermission) が、この 1 つの対応を使う。
describe('userHasPermission', () => {
  it('ロールのまとめた権限を持つユーザーは、それに含まれるルートの権限を持つ', () => {
    expect(userHasPermission(['storage:read', 'content:write'], 'readmes:write')).toBe(true)
    expect(userHasPermission(['storage:read', 'content:write'], 'tags:delete')).toBe(true)
    expect(userHasPermission(['storage:read', 'connections:manage'], 'connections:delete')).toBe(true)
  })

  it('まとめた権限に含まれないルートの権限は持たない', () => {
    expect(userHasPermission(['storage:read'], 'tags:write')).toBe(false)
    expect(userHasPermission(['storage:read', 'jobs:operate'], 'capacity:operate')).toBe(false)
  })

  it('対応の無い権限は、同じ名前の権限を持つときだけ持つ', () => {
    expect(userHasPermission(['audit:read'], 'audit:read')).toBe(true)
    expect(userHasPermission(['storage:read'], 'audit:read')).toBe(false)
  })
})
