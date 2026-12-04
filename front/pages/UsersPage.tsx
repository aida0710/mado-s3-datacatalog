import { useCallback, useEffect, useState, type FormEvent } from 'react'
import type { z } from 'zod'
import { narrowerThan } from '@mado/design-system/layout'
import { useMediaQuery } from '@mado/design-system/react'
import { DeleteConfirmDialog } from '../components/DeleteConfirmDialog'
import { RowDetailsToggle } from '../components/RowDetailsToggle'
import { SecretNotice } from '../components/SecretNotice'
import { api } from '../lib/api/client'
import type { ManagedUser, UserList } from '../../api/shared/schemas/users'
import { useAuth } from '../lib/auth-context'
import { isFromRowControl } from '../lib/rowClick'
import { useOpenRows } from '../lib/useOpenRows'
import { localizeMessage } from '../i18n/localizeMessage'
import { useLocale } from '../i18n/useLocale'
import { translate } from '../i18n/translate'

type UserRow = z.infer<typeof ManagedUser>

const ROLE_OPTIONS = [
  { id: 'viewer', get label() { return translate('adminPage.viewerReadOnly') }, get help() { return translate('adminPage.canBrowseStorage') } },
  { id: 'curator', get label() { return translate('adminPage.curatorEditContent') }, get help() { return translate('adminPage.canBrowseAndEditReadmesAndTags') } },
  { id: 'operator', get label() { return translate('adminPage.operatorRunJobs') }, get help() { return translate('adminPage.canBrowseRunScansUpdatePricingAndAbort') } },
  { id: 'admin', get label() { return translate('adminPage.adminFullAdministration') }, get help() { return translate('adminPage.canManageEverythingIncludingConnectionsSettingsUsersApi') } },
] as const

type RoleId = (typeof ROLE_OPTIONS)[number]['id']

function normalizeSsoRoleMapping(mapping: z.infer<typeof UserList>['ssoRoleMapping']) {
  const roleOrder = new Map(ROLE_OPTIONS.map((option, index) => [option.id, index]))
  return Object.entries(mapping)
    .map(([group, role]) => ({ group, role }))
    .sort((a, b) => (roleOrder.get(a.role) ?? 0) - (roleOrder.get(b.role) ?? 0)
      || a.group.localeCompare(b.group))
}

const STATUS_BADGES: Record<'active' | 'disabled', string> = {
  active: 'status-success',
  disabled: 'status-neutral',
}

function StatusBadge({ status }: { status: 'active' | 'disabled' }) {
  useLocale()
  return <span className={`status-badge ${STATUS_BADGES[status]}`}>{status}</span>
}

export default function UsersPage() {
  useLocale()
  const { user: currentUser } = useAuth()
  const [users, setUsers] = useState<UserRow[]>([])
  const [ssoRoleMappings, setSsoRoleMappings] = useState<Array<{ group: string; role: RoleId }>>([])
  // 対応表が空なら、AuthentikはSSOのログインの可否だけを決め、権限はMadoで管理する（API側と同じ決まり）。
  const ssoManagesRoles = ssoRoleMappings.length > 0
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [role, setRole] = useState<RoleId>('viewer')
  const [secret, setSecret] = useState<{ label: string; value: string } | null>(null)
  const [deleting, setDeleting] = useState<UserRow | null>(null)
  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<'' | UserRow['status']>('')
  const [openIds, toggleRow] = useOpenRows<string>()
  // 狭い画面ではメール・権限・認証の列を省く。どれも行を開いた編集欄に出ている。
  const isNarrow = useMediaQuery(narrowerThan('md'))

  const reload = useCallback(async () => {
    setError(null)
    try {
      const body = await api.users()
      setUsers(body.users)
      setSsoRoleMappings(normalizeSsoRoleMapping(body.ssoRoleMapping))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : translate('common.couldNotLoadUsers'))
    }
  }, [])

  useEffect(() => {
    let current = true
    api.users()
      .then(body => {
        if (!current) return
        setUsers(body.users)
        setSsoRoleMappings(normalizeSsoRoleMapping(body.ssoRoleMapping))
      })
      .catch(cause => {
        if (current) setError(cause instanceof Error ? cause.message : translate('common.couldNotLoadUsers'))
      })
    return () => { current = false }
  }, [])

  const createUser = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const formElement = event.currentTarget
    const form = new FormData(formElement)
    setError(null)
    try {
      await api.createUser({
        username: String(form.get('username')), email: String(form.get('email') ?? '') || null,
        displayName: String(form.get('displayName')), password: String(form.get('password')), roles: [String(form.get('role'))],
      })
      formElement.reset()
      setRole('viewer')
      setNotice(translate('adminPage.localUserCreatedAPasswordChangeIsRequired'))
      await reload()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : translate('adminPage.couldNotCreate'))
    }
  }

  const updateUser = async (event: FormEvent<HTMLFormElement>, user: UserRow) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    setError(null)
    setNotice(null)
    try {
      await api.updateUser(user.id, {
        displayName: String(form.get('displayName')),
        username: String(form.get('username')),
        status: form.get('status') === 'disabled' ? 'disabled' : 'active',
      })
      // 対応表があるときのSSO連携済みUserのRoleはAuthentikを正本としてlogin時に同期する。
      // disabledなform controlはFormDataに含まれないため、API呼び出し自体も明示的に省く。
      if (!(ssoManagesRoles && user.authMethods.includes('sso'))) {
        const nextRole = String(form.get('role'))
        if (user.roles.length !== 1 || user.roles[0] !== nextRole) {
          await api.updateUserRoles(user.id, [nextRole])
        }
      }
      setNotice(translate('adminPage.updated', { value0: String(form.get('displayName')) }))
      await reload()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : translate('adminPage.couldNotUpdate'))
    }
  }

  const resetPassword = async (user: UserRow) => {
    setError(null)
    setNotice(null)
    try {
      const { temporaryPassword } = await api.resetUserPassword(user.id)
      if (temporaryPassword) setSecret({ label: translate('adminPage.temporaryPasswordFor', { value0: user.displayName }), value: temporaryPassword })
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : translate('adminPage.couldNotResetPassword'))
    }
  }

  // 失敗したときは確認のダイアログに理由を出し、閉じずに残す。
  const deleteUser = async (user: UserRow) => {
    setError(null)
    setNotice(null)
    await api.deleteUser(user.id)
    setDeleting(null)
    setNotice(translate('adminPage.deleted', { value0: user.displayName }))
    await reload()
  }

  const needle = query.trim().toLowerCase()
  const visibleUsers = users.filter(user =>
    (!statusFilter || user.status === statusFilter)
    && (!needle || [user.displayName, user.username, user.email]
      .some(value => value?.toLowerCase().includes(needle))))
  const columnCount = isNarrow ? 3 : 6

  return (
    <section className="admin-users">
      {error && <p className="notice error" role="alert">{localizeMessage(error)}</p>}
      {notice && <p className="notice success" role="status">{localizeMessage(notice)}</p>}
      {secret && <SecretNotice secret={secret} note={translate('adminPage.shownOnlyOnce')} onClose={() => setSecret(null)} />}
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
                    <th scope="col">{translate('common.displayName')}</th>
                    {!isNarrow && <th scope="col">{translate('common.emailAddress')}</th>}
                    {!isNarrow && <th scope="col">{translate('adminPage.permissions')}</th>}
                    {!isNarrow && <th scope="col">{translate('adminPage.authentication')}</th>}
                    <th scope="col">{translate('common.status')}</th>
                    <th scope="col" className="responsive-table-toggle"><span className="sr-only">{translate('common.showDetails')}</span></th>
                  </tr>
                </thead>
                <tbody>
                  {visibleUsers.map(user => {
                    const isOpen = openIds.has(user.id)
                    const detailId = `admin-user-${user.id}`
                    const sso = user.authMethods.includes('sso')
                    const roleManagedBySso = sso && ssoManagesRoles
                    return [
                      <tr
                        key={user.id}
                        className={isOpen ? 'clickable-row selected' : 'clickable-row'}
                        onClick={event => { if (!isFromRowControl(event)) toggleRow(user.id) }}
                      >
                        <td>
                          <span className="user-name">
                            <strong>{user.displayName}</strong>
                            <span className="muted mono">{user.username ?? translate('adminPage.userIdNotSet')}</span>
                          </span>
                        </td>
                        {!isNarrow && <td className="break-word">{user.email ?? '—'}</td>}
                        {!isNarrow && <td>{user.roles.join(', ') || '—'}</td>}
                        {!isNarrow && <td>{user.authMethods.join(' + ') || translate('common.notSet')}</td>}
                        <td><StatusBadge status={user.status} /></td>
                        <td className="responsive-table-toggle">
                          <RowDetailsToggle open={isOpen} controls={detailId} onToggle={() => toggleRow(user.id)} />
                        </td>
                      </tr>,
                      isOpen && (
                        <tr key={`${user.id}-details`} id={detailId} className="responsive-table-details">
                          <td colSpan={columnCount}>
                            <form
                              className="admin-user-form"
                              aria-label={translate('adminPage.edit', { value0: user.displayName })}
                              onSubmit={event => void updateUser(event, user)}
                            >
                              <label className="field">
                                <span>{translate('common.displayName')}</span>
                                <input name="displayName" defaultValue={user.displayName} maxLength={128} required />
                              </label>
                              <label className="field">
                                <span>{translate('common.userIdLoginId')}</span>
                                <input name="username" defaultValue={user.username ?? ''} pattern="[A-Za-z0-9][A-Za-z0-9_.-]{0,63}" required />
                              </label>
                              {user.email && (
                                <div className="field readonly-field admin-user-form__wide">
                                  <span>{translate('common.emailAddress')}</span>
                                  <strong className="mono">{user.email}</strong>
                                  <small className="muted">
                                    {sso ? translate('adminPage.managedByTheSsoProviderAndCannotBe') : translate('common.thisAuthenticationIdentifierCannotBeChangedInMado')}
                                  </small>
                                </div>
                              )}
                              <label className="field">
                                <span>{translate('adminPage.permissions')}</span>
                                <select
                                  name="role"
                                  defaultValue={user.roles[0] ?? 'viewer'}
                                  disabled={roleManagedBySso}
                                  aria-describedby={roleManagedBySso ? `sso-role-help-${user.id}` : undefined}
                                >
                                  {ROLE_OPTIONS.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
                                </select>
                                {roleManagedBySso && (
                                  <small id={`sso-role-help-${user.id}`} className="muted">
                                    {translate('common.managedByYourSsoProviderAndCannotBe')}</small>
                                )}
                              </label>
                              <label className="field">
                                <span>{translate('common.status')}</span>
                                <select name="status" defaultValue={user.status}>
                                  <option value="active">{translate('adminPage.active')}</option>
                                  <option value="disabled">{translate('adminPage.disabled')}</option>
                                </select>
                              </label>
                              <dl className="admin-user-meta admin-user-form__wide">
                                <div><dt>{translate('adminPage.internalId')}</dt><dd className="mono">{user.id}</dd></div>
                                <div><dt>{translate('adminPage.authentication')}</dt><dd>{user.authMethods.join(' + ') || translate('common.notSet')}</dd></div>
                              </dl>
                              <div className="admin-user-form__actions admin-user-form__wide">
                                <button type="submit" className="button primary">{translate('common.save')}</button>
                                {!(sso && !user.authMethods.includes('local')) && (
                                  <button type="button" className="button" onClick={() => void resetPassword(user)}>{translate('adminPage.resetPassword')}</button>
                                )}
                                {user.id !== currentUser?.id && (
                                  <button type="button" className="button danger" onClick={() => setDeleting(user)}>{translate('common.delete')}</button>
                                )}
                              </div>
                            </form>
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
        <form className="admin-create-form" onSubmit={createUser} aria-labelledby="admin-create-user-title">
          <div className="section-heading"><h2 id="admin-create-user-title">{translate('adminPage.addUser')}</h2></div>
          <div className="admin-form-grid">
            <label className="field"><span>{translate('common.displayName')}</span><input name="displayName" placeholder={translate('adminPage.eGMadoCurator')} required /></label>
            <label className="field"><span>{translate('common.userIdLoginId')}</span><input name="username" placeholder={translate('adminPage.eGCurator')} pattern="[A-Za-z0-9][A-Za-z0-9_.-]{0,63}" required /></label>
            <label className="field"><span>{translate('adminPage.emailAddressOptional')}</span><input name="email" type="email" placeholder="email@example.jp" /></label>
            <label className="field"><span>{translate('adminPage.initialPasswordAtLeast12Characters')}</span><input name="password" type="password" minLength={12} autoComplete="new-password" required /></label>
            <label className="field admin-form-grid__wide">
              <span>{translate('adminPage.permissions')}</span>
              <select name="role" value={role} onChange={event => setRole(event.target.value as RoleId)}>
                {ROLE_OPTIONS.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
              </select>
              <small className="muted">{ROLE_OPTIONS.find(option => option.id === role)?.help}</small>
            </label>
          </div>
          <button type="submit" className="button primary">{translate('common.create')}</button>
        </form>
        <blockquote className="sso-guidance">
          {ssoManagesRoles ? (
            <>
              <p>{translate('adminPage.forSsoTheFollowingAuthentikGroupsMapTo')}</p>
              <ul>
                {ssoRoleMappings.map(({ group, role }) => (
                  <li key={group}>
                    <code>{group}</code>
                    <span aria-hidden="true">→</span>
                    <strong>{ROLE_OPTIONS.find(option => option.id === role)?.label}</strong>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p>{translate('adminPage.ssoUserPermissionsAreManagedInMado')}</p>
          )}
        </blockquote>
      </section>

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
