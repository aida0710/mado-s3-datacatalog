import { useAuth } from './auth-context'

/**
 * サインイン中のユーザーが接続を管理できるか (connections:manage)。
 * 接続の設定を直せる人にだけ、接続設定への導線や「設定で変更できます」を出すのに使う。
 * 直せない人に設定の場所を案内しても、開いた先で何もできない。
 */
export function useCanManageConnections(): boolean {
  return useAuth().user?.permissions.includes('connections:manage') ?? false
}
