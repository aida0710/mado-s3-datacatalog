import { useCallback, useEffect, useState } from 'react'
import type { z } from 'zod'
import { api } from './api/client'
import type { UserCreateInput, UserUpdateInput } from './api/users-client'
import type { ManagedUser, UserList } from '../../api/shared/schemas/users'
import { ROLE_OPTIONS, type RoleId } from '../i18n/userRoleOptions'
import { translate } from '../i18n/translate'

export type UserRow = z.infer<typeof ManagedUser>
export interface SsoRoleMappingRow { group: string; role: RoleId }

function normalizeSsoRoleMapping(mapping: z.infer<typeof UserList>['ssoRoleMapping']): SsoRoleMappingRow[] {
  const roleOrder = new Map(ROLE_OPTIONS.map((option, index) => [option.id, index]))
  return Object.entries(mapping)
    .map(([group, role]) => ({ group, role }))
    .sort((a, b) => (roleOrder.get(a.role) ?? 0) - (roleOrder.get(b.role) ?? 0)
      || a.group.localeCompare(b.group))
}

/**
 * Users の画面のユーザー一覧と、その変更。変更に失敗したときは、押したフォームが理由を出すので、
 * 投げられたものをそのまま呼び出し側へ返す。一覧の読み込みの失敗だけを loadError に持つ。
 */
export function useManagedUsers() {
  const [users, setUsers] = useState<UserRow[]>([])
  const [ssoRoleMappings, setSsoRoleMappings] = useState<SsoRoleMappingRow[]>([])
  const [loadError, setLoadError] = useState<string | null>(null)

  const applyList = useCallback((body: z.infer<typeof UserList>) => {
    setUsers(body.users)
    setSsoRoleMappings(normalizeSsoRoleMapping(body.ssoRoleMapping))
  }, [])

  const reload = useCallback(async () => {
    setLoadError(null)
    try {
      applyList(await api.users())
    } catch (cause) {
      setLoadError(cause instanceof Error ? cause.message : translate('common.couldNotLoadUsers'))
    }
  }, [applyList])

  useEffect(() => {
    let current = true
    api.users()
      .then(body => { if (current) applyList(body) })
      .catch(cause => {
        if (current) setLoadError(cause instanceof Error ? cause.message : translate('common.couldNotLoadUsers'))
      })
    return () => { current = false }
  }, [applyList])

  async function createUser(input: UserCreateInput) {
    await api.createUser(input)
    await reload()
  }

  /** roles を渡したときだけ、今の Role と違えば置き換える。 */
  async function updateUser(user: UserRow, change: { profile: UserUpdateInput; roles?: string[] }) {
    await api.updateUser(user.id, change.profile)
    const roles = change.roles
    if (roles && !(user.roles.length === roles.length && user.roles.every(role => roles.includes(role)))) {
      await api.updateUserRoles(user.id, roles)
    }
    await reload()
  }

  /** 一時パスワードを作り直して返す。 */
  async function resetPassword(user: UserRow): Promise<string | undefined> {
    const { temporaryPassword } = await api.resetUserPassword(user.id)
    return temporaryPassword
  }

  async function deleteUser(user: UserRow) {
    await api.deleteUser(user.id)
    await reload()
  }

  return { users, ssoRoleMappings, loadError, createUser, updateUser, resetPassword, deleteUser }
}
