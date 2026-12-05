import { useState } from 'react'
import { narrowerThan } from '@mado/design-system/layout'
import { useMediaQuery } from '@mado/design-system/react'
import { ActionConfirmDialog } from '../components/ActionConfirmDialog'
import { DeleteConfirmDialog } from '../components/DeleteConfirmDialog'
import { RowDetailsToggle } from '../components/RowDetailsToggle'
import { UserCreateForm } from '../components/UserCreateForm'
import { UserEditForm } from '../components/UserEditForm'
import { useAuth } from '../lib/auth-context'
import { isFromRowControl } from '../lib/rowClick'
import { useManagedUsers, type UserRow } from '../lib/useManagedUsers'
import { useOpenRows } from '../lib/useOpenRows'
import { localizeMessage } from '../i18n/localizeMessage'
import { roleName, roleOption } from '../i18n/userRoleOptions'
import { useLocale } from '../i18n/useLocale'
import { translate } from '../i18n/translate'

const STATUS_BADGES: Record<UserRow['status'], string> = {
  active: 'status-success',
  disabled: 'status-neutral',
}

// 絞り込みの選択肢・編集欄と同じ表記にする。
const STATUS_LABEL_KEYS = { active: 'adminPage.active', disabled: 'adminPage.disabled' } as const

function StatusBadge({ status }: { status: UserRow['status'] }) {
  useLocale()
  return <span className={`status-badge ${STATUS_BADGES[status]}`}>{translate(STATUS_LABEL_KEYS[status])}</span>
}

export default function UsersPage() {
  useLocale()
  const { user: currentUser } = useAuth()
  const managed = useManagedUsers()
  const { users, ssoRoleMappings } = managed
  // 対応表が空なら、AuthentikはSSOのログインの可否だけを決め、権限はMadoで管理する（API側と同じ決まり）。
  const ssoManagesRoles = ssoRoleMappings.length > 0
  // 削除のように行ごと消える操作の結果だけを一覧の上に出す。保存の結果は押したフォームの中に出す。
  const [notice, setNotice] = useState<string | null>(null)
  const [temporaryPassword, setTemporaryPassword] = useState<{ userId: string; label: string; value: string } | null>(null)
  const [resetting, setResetting] = useState<UserRow | null>(null)
  const [deleting, setDeleting] = useState<UserRow | null>(null)
  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<'' | UserRow['status']>('')
  const [openIds, toggleRow] = useOpenRows<string>()
  // 狭い画面ではメール・権限・認証の列を省く。どれも行を開いた編集欄に出ている。
  const isNarrow = useMediaQuery(narrowerThan('md'))

  // 失敗したときは確認のダイアログに理由を出し、閉じずに残す。
  const resetPassword = async (user: UserRow) => {
    const value = await managed.resetPassword(user)
    setResetting(null)
    if (value) setTemporaryPassword({ userId: user.id, label: translate('adminPage.temporaryPasswordFor', { value0: user.displayName }), value })
  }

  const deleteUser = async (user: UserRow) => {
    setNotice(null)
    await managed.deleteUser(user)
    setDeleting(null)
    setNotice(translate('adminPage.deleted', { value0: user.displayName }))
  }

  const needle = query.trim().toLowerCase()
  const visibleUsers = users.filter(user =>
    (!statusFilter || user.status === statusFilter)
    && (!needle || [user.displayName, user.username, user.email]
      .some(value => value?.toLowerCase().includes(needle))))
  const columnCount = isNarrow ? 3 : 6

  return (
    <section className="admin-users">
      {managed.loadError && <p className="notice error" role="alert">{localizeMessage(managed.loadError)}</p>}
      {notice && <p className="notice success" role="status">{localizeMessage(notice)}</p>}
      {users.length > 0 && (
        <>
          <div className="admin-toolbar" role="search">
            <input
              type="search"
              aria-label={translate('adminPage.searchUsers')}
              placeholder={translate('adminPage.displayNameUserIdOrEmailAddress')}
              value={query}
              onChange={event => setQuery(event.target.value)}
            />
            <select
              aria-label={translate('adminPage.filterByStatus')}
              value={statusFilter}
              onChange={event => setStatusFilter(event.target.value as '' | UserRow['status'])}
            >
              <option value="">{translate('adminPage.allStatuses')}</option>
              <option value="active">{translate('adminPage.active')}</option>
              <option value="disabled">{translate('adminPage.disabled')}</option>
            </select>
          </div>
          {visibleUsers.length === 0 ? (
            <p className="state-message">{translate('adminPage.noUsersMatchTheseConditions')}</p>
          ) : (
            <div className="table-scroll">
              <table className="responsive-table admin-users-table">
                <thead>
                  <tr>
                    <th scope="col">{translate('columnHeader.displayName')}</th>
                    {!isNarrow && <th scope="col">{translate('columnHeader.emailAddress')}</th>}
                    {!isNarrow && <th scope="col">{translate('columnHeader.permissions')}</th>}
                    {!isNarrow && <th scope="col">{translate('columnHeader.authentication')}</th>}
                    <th scope="col">{translate('columnHeader.status')}</th>
                    <th scope="col" className="responsive-table-toggle"><span className="sr-only">{translate('common.showDetails')}</span></th>
                  </tr>
                </thead>
                <tbody>
                  {visibleUsers.map(user => {
                    const isOpen = openIds.has(user.id)
                    const detailId = `admin-user-${user.id}`
                    const isSelf = user.id === currentUser?.id
                    return [
                      <tr
                        key={user.id}
                        className={isOpen ? 'clickable-row selected' : 'clickable-row'}
                        onClick={event => { if (!isFromRowControl(event)) toggleRow(user.id) }}
                      >
                        <td>
                          <span className="user-name">
                            <strong>
                              {user.displayName}
                              {isSelf && <span className="user-name__self">{translate('adminPage.yourself')}</span>}
                            </strong>
                            <span className="muted mono">{user.username ?? translate('adminPage.userIdNotSet')}</span>
                          </span>
                        </td>
                        {!isNarrow && <td className="break-word">{user.email ?? '—'}</td>}
                        {!isNarrow && <td>{user.roles.map(roleName).join(', ') || '—'}</td>}
                        {!isNarrow && <td>{user.authMethods.join(' + ') || translate('common.notSet')}</td>}
                        <td><StatusBadge status={user.status} /></td>
                        <td className="responsive-table-toggle">
                          <RowDetailsToggle open={isOpen} controls={detailId} onToggle={() => toggleRow(user.id)} />
                        </td>
                      </tr>,
                      isOpen && (
                        <tr key={`${user.id}-details`} id={detailId} className="responsive-table-details">
                          <td colSpan={columnCount}>
                            <UserEditForm
                              user={user}
                              isSelf={isSelf}
                              roleManagedBySso={user.authMethods.includes('sso') && ssoManagesRoles}
                              temporaryPassword={temporaryPassword?.userId === user.id ? temporaryPassword : null}
                              onCloseTemporaryPassword={() => setTemporaryPassword(null)}
                              onSave={change => managed.updateUser(user, change)}
                              onResetPassword={() => setResetting(user)}
                              onDelete={() => setDeleting(user)}
                            />
                          </td>
                        </tr>
                      ),
                    ]
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      <section className="admin-section">
        <UserCreateForm onCreate={managed.createUser} />
        <blockquote className="sso-guidance">
          {ssoManagesRoles ? (
            <>
              <p>{translate('adminPage.forSsoTheFollowingAuthentikGroupsMapTo')}</p>
              <ul>
                {ssoRoleMappings.map(({ group, role }) => (
                  <li key={group}>
                    <code>{group}</code>
                    <span aria-hidden="true">→</span>
                    <strong>{roleOption(role)?.label}</strong>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p>{translate('adminPage.ssoUserPermissionsAreManagedInMado')}</p>
          )}
        </blockquote>
      </section>

      {resetting && (
        <ActionConfirmDialog
          title={translate('adminPage.resetPassword')}
          confirmLabel={translate('adminPage.resetPassword')}
          pendingLabel={translate('common.loading')}
          onConfirm={() => resetPassword(resetting)}
          onCancel={() => setResetting(null)}
        >
          {translate('adminPage.confirmPasswordReset', { value0: resetting.displayName })}
        </ActionConfirmDialog>
      )}
      {deleting && (
        <DeleteConfirmDialog
          title={translate('adminPage.deleteUser')}
          onConfirm={() => deleteUser(deleting)}
          onCancel={() => setDeleting(null)}
        >
          {translate('adminPage.confirmUserDeletion', { value0: deleting.displayName })}
        </DeleteConfirmDialog>
      )}
    </section>
  )
}
