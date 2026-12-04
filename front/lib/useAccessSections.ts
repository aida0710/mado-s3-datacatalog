import { useHasPermission } from './useHasPermission'

/**
 * Settings の Access の中で、ログイン中のユーザーが開けるタブ。どれも開けなければ Access のタブ自体を出さない。
 * Settings のタブと Access の中のタブで同じ決まりを使うため、ここにまとめる。
 */
export function useAccessSections(): { users: boolean; tokens: boolean; audit: boolean; hasAny: boolean } {
  const users = useHasPermission('users:manage')
  const tokens = useHasPermission('service_accounts:manage')
  const audit = useHasPermission('audit:read')
  return { users, tokens, audit, hasAny: users || tokens || audit }
}
