import type { InternalApiPermission } from './access-token-permissions.js'

// ブラウザのユーザーが、ルートの求める権限を持っているか。
// ルートは機能ごとの権限 (readmes:write など) で確かめるが、ユーザーのロールはまとめた権限
// (content:write など) を持つ。その対応をここで決め、API の検査と画面の出し分けの両方で使う。
// 画面で別の対応を書くと、API が断る操作を画面が出す (またはその逆) ずれが起きるため。

// トークンは個別の許可を使い、既存のブラウザのロールはこれまでの振る舞いを保つ。
const USER_PERMISSION_ALIASES: Partial<Record<InternalApiPermission, string>> = {
  'connections:read': 'storage:read', 'connections:delete': 'connections:manage',
  'readmes:read': 'storage:read', 'readmes:write': 'content:write',
  'tags:read': 'storage:read', 'tags:write': 'content:write', 'tags:delete': 'content:write',
  'favorites:read': 'storage:read', 'favorites:write': 'content:write', 'favorites:delete': 'content:write',
  'jobs:read': 'storage:read', 'capacity:read': 'storage:read', 'capacity:operate': 'connections:manage',
  'pricing:read': 'storage:read', 'pricing:refresh': 'jobs:operate',
  'settings:read': 'storage:read', 'users:read': 'users:manage',
  'service_accounts:read': 'service_accounts:manage',
}

export function userHasPermission(permissions: readonly string[], permission: string): boolean {
  return permissions.includes(permission)
    || permissions.includes(USER_PERMISSION_ALIASES[permission as InternalApiPermission] ?? permission)
}
