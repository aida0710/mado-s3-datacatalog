import { describe, expect, it } from 'vitest'
import { INTERNAL_API_PERMISSIONS } from '../shared/access-token-permissions.js'
import { userHasPermission as sharedUserHasPermission } from '../shared/user-permissions.js'
import { userHasPermission } from './user-permissions.js'

// 画面は api/shared/user-permissions.ts の対応で操作を出し分け、API はこのディレクトリの対応で断る。2 つがずれると、
// 画面が出した操作を API が断る (またはその逆)。API が api/shared の対応を使うようになるまで、同じ答えを返すか確かめる。
const ROLE_PERMISSIONS = [
  ['storage:read'],
  ['storage:read', 'content:write'],
  ['storage:read', 'jobs:operate'],
  ['storage:read', 'content:write', 'jobs:operate', 'connections:manage', 'settings:manage', 'users:manage', 'service_accounts:manage', 'audit:read'],
]

describe('userHasPermission の api/shared の写し', () => {
  it.each(ROLE_PERMISSIONS)('ロールの権限 %j で、どのルートの権限にも API の検査と同じ答えを返す', (...permissions) => {
    for (const permission of INTERNAL_API_PERMISSIONS) {
      expect(sharedUserHasPermission(permissions, permission), permission).toBe(userHasPermission(permissions, permission))
    }
  })
})
