import type { AuthContextValue } from '../lib/auth-context'
import { AUTH_FIXTURE } from '../lib/auth-fixture'

// 組み込みのロールが持つ権限 (api/migrations/021_auth.sql。lineage の権限は 046 で消した)。
// 画面の出し分けはユーザーの権限で決まるので、テストも実際のロールと同じ組み合わせで描く。
const ROLE_PERMISSIONS = {
  viewer: ['storage:read'],
  curator: ['storage:read', 'content:write'],
  operator: ['storage:read', 'jobs:operate'],
  admin: [
    'storage:read', 'content:write', 'jobs:operate', 'connections:manage', 'settings:manage',
    'users:manage', 'service_accounts:manage', 'audit:read',
  ],
} as const satisfies Record<string, readonly string[]>

export type BuiltInRole = keyof typeof ROLE_PERMISSIONS

/** そのロールでサインインしているときの AuthContext の値。 */
export function authAsRole(role: BuiltInRole): AuthContextValue {
  const user = AUTH_FIXTURE.user
  if (!user) throw new Error('AUTH_FIXTURE has no user')
  return { ...AUTH_FIXTURE, user: { ...user, roles: [role], permissions: [...ROLE_PERMISSIONS[role]] } }
}
