import type { InternalApiPermission } from '../../api/shared/access-token-permissions'
import { userHasPermission } from '../../api/shared/user-permissions'
import { useAuth } from './auth-context'

/**
 * ログイン中のユーザーが、その操作の API が求める権限を持っているか。権限の無い操作を隠す・無効にするのに使う。
 * permission には、操作の API のルートが確かめる権限 (api/lib/internal-api-permission-policy.ts の表) を渡す。
 * ロールの持つまとめた権限 (content:write など) への読み替えは API と同じ userHasPermission に任せる。
 * 実際に断るのは API (403) で、ここは導線を出し分けるだけ。
 */
export function useHasPermission(permission: InternalApiPermission): boolean {
  const { user } = useAuth()
  return user !== null && userHasPermission(user.permissions, permission)
}
