import { describe, expect, it } from 'vitest'
import { userHasPermission as apiUserHasPermission } from '../lib/user-permissions.js'
import { INTERNAL_API_PERMISSIONS } from './access-token-permissions.js'
import { userHasPermission } from './user-permissions.js'

// 画面は api/shared の対応で操作を出し分け、API は api/lib の対応で断る。2 つがずれると、
// 画面が出した操作を API が断る (またはその逆)。api/lib がこのファイルを使うようになるまで、同じ答えを返すか確かめる。
const ROLE_PERMISSIONS = [
  ['storage:read'],
  ['storage:read', 'content:write'],
  ['storage:read', 'jobs:operate'],
  ['storage:read', 'content:write', 'jobs:operate', 'connections:manage', 'settings:manage', 'users:manage', 'service_accounts:manage', 'audit:read'],
]

describe('userHasPermission (api/shared)', () => {
  it.each(ROLE_PERMISSIONS)('ロールの権限 %j で、どのルートの権限にも API の検査と同じ答えを返す', (...permissions) => {
    for (const permission of INTERNAL_API_PERMISSIONS) {
      expect(userHasPermission(permissions, permission), permission).toBe(apiUserHasPermission(permissions, permission))
    }
  })
})
