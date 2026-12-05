import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { FormResultMessage, type FormResult } from './FormResultMessage'
import { SecretNotice } from './SecretNotice'
import type { UserUpdateInput } from '../lib/api/users-client'
import type { UserRow } from '../lib/useManagedUsers'
import { USERNAME_PATTERN } from '../../api/shared/username-rule'
import { TranslatedMessage } from '../i18n/TranslatedMessage'
import { ROLE_OPTIONS, roleOption, type RoleId } from '../i18n/userRoleOptions'
import { useLocale } from '../i18n/useLocale'
import { translate } from '../i18n/translate'

interface Props {
  user: UserRow
  /** 操作している管理者自身の行か。自分の権限・状態・パスワードの再発行・削除は、ここからはさせない。 */
  isSelf: boolean
  /** SSO の group で権限を決めているか（対応表が空でない SSO のユーザー）。 */
  roleManagedBySso: boolean
  /** 再発行したばかりの一時パスワード。この行の中に一度だけ出す。 */
  temporaryPassword: { label: string; value: string } | null
  onCloseTemporaryPassword: () => void
  onSave: (change: { profile: UserUpdateInput; roles?: string[] }) => Promise<void>
  onResetPassword: () => void
  onDelete: () => void
}

/** Users の一覧で行を開いた中の、ユーザーの編集欄。 */
export function UserEditForm({
  user, isSelf, roleManagedBySso, temporaryPassword, onCloseTemporaryPassword, onSave, onResetPassword, onDelete,
}: Props) {
  useLocale()
  const [role, setRole] = useState<string>(user.roles[0] ?? 'viewer')
  const [result, setResult] = useState<FormResult | null>(null)
  const sso = user.authMethods.includes('sso')
  // SSO だけで入るユーザーのパスワードは IdP が持つので、再発行できない（API と同じ決まり）。
  const hasMadoPassword = !(sso && !user.authMethods.includes('local'))
  const roleEditable = !roleManagedBySso && !isSelf
  const ids = {
    username: `admin-user-username-${user.id}`,
    usernameRule: `admin-user-username-rule-${user.id}`,
    role: `admin-user-role-${user.id}`,
    roleHelp: `admin-user-role-help-${user.id}`,
    selfLocked: `admin-user-self-locked-${user.id}`,
  }

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const displayName = String(form.get('displayName'))
    // 無効にした選択欄は FormData に入らないので、変えられない項目は送らない。
    const profile: UserUpdateInput = {
      displayName,
      username: String(form.get('username')),
      ...(isSelf ? {} : { status: form.get('status') === 'disabled' ? 'disabled' : 'active' }),
      ...(sso ? {} : { email: String(form.get('email') ?? '').trim() || null }),
    }
    setResult(null)
    try {
      await onSave({ profile, roles: roleEditable ? [role] : undefined })
      setResult({ kind: 'success', message: translate('adminPage.updated', { value0: displayName }) })
    } catch (cause) {
      setResult({ kind: 'error', message: cause instanceof Error ? cause.message : translate('adminPage.couldNotUpdate') })
    }
  }

  return (
    <form
      className="admin-user-form"
      aria-label={translate('adminPage.edit', { value0: user.displayName })}
      onSubmit={event => void submit(event)}
    >
      <label className="field">
        <span>{translate('common.displayName')}</span>
        <input name="displayName" defaultValue={user.displayName} maxLength={128} required />
      </label>
      {/* 決まりの説明は欄の名前に含めず、説明として読ませる。 */}
      <div className="field">
        <label htmlFor={ids.username}>{translate('common.userIdLoginId')}</label>
        <input id={ids.username} name="username" defaultValue={user.username ?? ''} pattern={USERNAME_PATTERN} aria-describedby={ids.usernameRule} required />
        <small id={ids.usernameRule} className="muted">{translate('adminPage.userIdRule')}</small>
      </div>
      {sso ? user.email && (
        <div className="field readonly-field admin-user-form__wide">
          <span>{translate('common.emailAddress')}</span>
          <strong className="mono">{user.email}</strong>
          <small className="muted">{translate('adminPage.managedByTheSsoProviderAndCannotBe')}</small>
        </div>
      ) : (
        <label className="field admin-user-form__wide">
          <span>{translate('adminPage.emailAddressOptional')}</span>
          <input name="email" type="email" defaultValue={user.email ?? ''} maxLength={320} />
        </label>
      )}
      <div className="field">
        <label htmlFor={ids.role}>{translate('adminPage.permissions')}</label>
        <select
          id={ids.role}
          name="role"
          value={role}
          onChange={event => setRole(event.target.value)}
          disabled={!roleEditable}
          aria-describedby={isSelf ? ids.selfLocked : ids.roleHelp}
        >
          {ROLE_OPTIONS.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
        </select>
        {!isSelf && (
          <small id={ids.roleHelp} className="muted">
            {roleManagedBySso ? translate('common.managedByYourSsoProviderAndCannotBe') : roleOption(role as RoleId)?.help}
          </small>
        )}
      </div>
      <label className="field">
        <span>{translate('common.status')}</span>
        <select name="status" defaultValue={user.status} disabled={isSelf} aria-describedby={isSelf ? ids.selfLocked : undefined}>
          <option value="active">{translate('adminPage.active')}</option>
          <option value="disabled">{translate('adminPage.disabled')}</option>
        </select>
      </label>
      {isSelf && (
        <p id={ids.selfLocked} className="muted admin-user-form__note admin-user-form__wide">{translate('adminPage.ownRoleAndStatusCannotBeChanged')}</p>
      )}
      <dl className="admin-user-meta admin-user-form__wide">
        <div><dt>{translate('adminPage.internalId')}</dt><dd className="mono">{user.id}</dd></div>
        {/* 狭い画面では表の「Authentication」の列を隠し、ここで代わりに見せるので、列の見出しと同じ言葉にする。 */}
        <div><dt>{translate('columnHeader.authentication')}</dt><dd>{user.authMethods.join(' + ') || translate('common.notSet')}</dd></div>
      </dl>
      {temporaryPassword && (
        <div className="admin-user-form__wide">
          <SecretNotice secret={temporaryPassword} note={translate('adminPage.shownOnlyOnce')} onClose={onCloseTemporaryPassword} />
        </div>
      )}
      <div className="admin-user-form__wide">
        <FormResultMessage result={result} />
      </div>
      <div className="admin-user-form__actions admin-user-form__wide">
        <button type="submit" className="button primary">{translate('common.save')}</button>
        {!isSelf && hasMadoPassword && (
          <button type="button" className="button" onClick={onResetPassword}>{translate('adminPage.resetPassword')}</button>
        )}
        {!isSelf && (
          <button type="button" className="button danger" onClick={onDelete}>{translate('common.delete')}</button>
        )}
      </div>
      {isSelf && hasMadoPassword && (
        <p className="muted admin-user-form__note admin-user-form__wide">
          <TranslatedMessage message="adminPage.changeYourOwnPasswordIn" values={{ value0: <Link to="/settings/account">{translate('section.account')}</Link> }} />
        </p>
      )}
    </form>
  )
}
