import { useState, type FormEvent } from 'react'
import { FormResultMessage, type FormResult } from './FormResultMessage'
import type { UserCreateInput } from '../lib/api/users-client'
import { USERNAME_PATTERN } from '../../api/shared/username-rule'
import { ROLE_OPTIONS, roleOption, type RoleId } from '../i18n/userRoleOptions'
import { useLocale } from '../i18n/useLocale'
import { translate } from '../i18n/translate'

/** Users の一覧の下の、Local User を追加するフォーム。 */
export function UserCreateForm({ onCreate }: { onCreate: (input: UserCreateInput) => Promise<void> }) {
  useLocale()
  const [role, setRole] = useState<RoleId>('viewer')
  const [result, setResult] = useState<FormResult | null>(null)

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const formElement = event.currentTarget
    const form = new FormData(formElement)
    setResult(null)
    try {
      await onCreate({
        username: String(form.get('username')), email: String(form.get('email') ?? '') || null,
        displayName: String(form.get('displayName')), password: String(form.get('password')), roles: [role],
      })
      formElement.reset()
      setRole('viewer')
      setResult({ kind: 'success', message: translate('adminPage.localUserCreatedAPasswordChangeIsRequired') })
    } catch (cause) {
      setResult({ kind: 'error', message: cause instanceof Error ? cause.message : translate('adminPage.couldNotCreate') })
    }
  }

  return (
    <form className="admin-create-form" onSubmit={event => void submit(event)} aria-labelledby="admin-create-user-title">
      <div className="section-heading"><h2 id="admin-create-user-title">{translate('adminPage.addUser')}</h2></div>
      <div className="admin-form-grid">
        <label className="field"><span>{translate('common.displayName')}</span><input name="displayName" placeholder={translate('adminPage.eGMadoCurator')} maxLength={128} required /></label>
        {/* 決まりの説明は欄の名前に含めず、説明として読ませる。 */}
        <div className="field">
          <label htmlFor="admin-create-username">{translate('common.userIdLoginId')}</label>
          <input id="admin-create-username" name="username" placeholder={translate('adminPage.eGCurator')} pattern={USERNAME_PATTERN} aria-describedby="admin-create-username-rule" required />
          <small id="admin-create-username-rule" className="muted">{translate('adminPage.userIdRule')}</small>
        </div>
        <label className="field"><span>{translate('adminPage.emailAddressOptional')}</span><input name="email" type="email" placeholder="email@example.jp" /></label>
        <label className="field"><span>{translate('adminPage.initialPasswordAtLeast12Characters')}</span><input name="password" type="password" minLength={12} autoComplete="new-password" required /></label>
        <div className="field admin-form-grid__wide">
          <label htmlFor="admin-create-role">{translate('adminPage.permissions')}</label>
          <select id="admin-create-role" name="role" value={role} onChange={event => setRole(event.target.value as RoleId)} aria-describedby="admin-create-role-help">
            {ROLE_OPTIONS.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
          </select>
          <small id="admin-create-role-help" className="muted">{roleOption(role)?.help}</small>
        </div>
      </div>
      <FormResultMessage result={result} />
      <button type="submit" className="button primary">{translate('common.create')}</button>
    </form>
  )
}
