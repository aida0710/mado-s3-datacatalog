import { useId, useState, type ChangeEvent } from 'react'
import { authClient } from '../lib/api/auth-client'
import { useAuth } from '../lib/auth-context'
import {
  ACCOUNT_PROFILE_FIELDS, validateAccountProfile, type AccountProfileErrors, type AccountProfileField,
} from '../lib/accountProfileValidation'
import { FormField } from './FormField'
import { FormResultMessage, type FormResult } from './FormResultMessage'
import { fieldInputProps } from './formFieldAttributes'
import { useLocale } from '../i18n/useLocale'
import { translate } from '../i18n/translate'

/**
 * 表示名・ユーザー ID・署名の編集。空欄や使えない文字は、送る前に欄の下へ出す。
 * 保存できなかった理由 (API の誤り) は保存のボタンの下に出し、そこまで送ってフォーカスを移す。
 */
export function AccountProfileForm() {
  useLocale()
  const auth = useAuth()
  const idPrefix = useId()
  const [values, setValues] = useState(() => ({
    displayName: auth.user?.displayName ?? '',
    username: auth.user?.username ?? '',
    signatureName: auth.user?.signatureName ?? '',
  }))
  const [fieldErrors, setFieldErrors] = useState<AccountProfileErrors>({})
  const [saved, setSaved] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<FormResult | null>(null)
  const inputId = (field: AccountProfileField) => `${idPrefix}-${field}`

  const change = (field: AccountProfileField, value: string) => {
    setValues(current => ({ ...current, [field]: value }))
    // 直し始めた欄の誤りは消す。
    setFieldErrors(current => ({ ...current, [field]: undefined }))
    setSaved(false)
  }

  const commit = async () => {
    const errors = validateAccountProfile(values)
    setFieldErrors(errors)
    const firstInvalid = ACCOUNT_PROFILE_FIELDS.find(field => errors[field] !== undefined)
    if (firstInvalid) {
      document.getElementById(inputId(firstInvalid))?.focus()
      return
    }
    const next = {
      displayName: values.displayName.trim(),
      username: values.username.trim(),
      signatureName: values.signatureName.trim(),
    }
    setSaving(true)
    setError(null)
    try {
      await authClient.updateProfile(next)
      await auth.reload()
      setValues(next)
      setSaved(true)
    } catch (cause) {
      setError({ kind: 'error', message: cause instanceof Error ? cause.message : translate('signatureSettings.couldNotSaveAccount') })
    } finally {
      setSaving(false)
    }
  }

  const inputProps = (field: AccountProfileField, { hasHelp = false } = {}) => ({
    ...fieldInputProps(inputId(field), { required: true, hasHelp, errorKey: fieldErrors[field] }),
    value: values[field],
    onChange: (event: ChangeEvent<HTMLInputElement>) => change(field, event.target.value),
  })

  return (
    // 確かめるのは validateAccountProfile。ブラウザの検証は欄の下に理由を出せないので使わない。
    <form className="account-form" noValidate onSubmit={event => { event.preventDefault(); void commit() }}>
      <FormField
        inputId={inputId('displayName')}
        label={translate('common.displayName')}
        required
        errorKey={fieldErrors.displayName}
      >
        <input {...inputProps('displayName')} maxLength={128} autoComplete="name" />
      </FormField>
      <FormField
        inputId={inputId('username')}
        label={translate('common.userIdLoginId')}
        required
        help={translate('accountProfileForm.userIdRule')}
        errorKey={fieldErrors.username}
      >
        <input {...inputProps('username', { hasHelp: true })} maxLength={64} autoComplete="username" spellCheck={false} />
      </FormField>
      {auth.user?.email && (
        <div className="field readonly-field">
          <span>{translate('common.emailAddress')}</span>
          <strong className="mono">{auth.user.email}</strong>
          <small className="muted">
            {auth.user.authMethods.includes('sso') ? translate('common.managedByYourSsoProviderAndCannotBe') : translate('common.thisAuthenticationIdentifierCannotBeChangedInMado')}
          </small>
        </div>
      )}
      <FormField
        inputId={inputId('signatureName')}
        label={translate('signatureSettings.signature')}
        required
        help={translate('signatureSettings.recordedInThisAccountSHistoryWhenEditing')}
        errorKey={fieldErrors.signatureName}
      >
        <input
          {...inputProps('signatureName', { hasHelp: true })}
          maxLength={128}
          placeholder={translate('common.exampleEditor')}
          autoComplete="nickname"
          aria-label={translate('signatureSettings.signatureName')}
        />
      </FormField>
      <div className="form-submit-row">
        <button type="submit" className="button primary" disabled={saving}>{saving ? translate('common.saving') : translate('common.save')}</button>
        {saved && <span className="form-submit-row__status" role="status">{translate('signatureSettings.saved')}</span>}
      </div>
      <FormResultMessage result={error} />
    </form>
  )
}
