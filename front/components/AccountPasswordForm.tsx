import { useId, useState, type FormEvent } from 'react'
import { authClient } from '../lib/api/auth-client'
import { useAuth } from '../lib/auth-context'
import { fieldInputProps } from './formFieldAttributes'
import { FormField } from './FormField'
import { FormResultMessage, type FormResult } from './FormResultMessage'
import { localizeMessage } from '../i18n/localizeMessage'
import { useLocale } from '../i18n/useLocale'
import { translate } from '../i18n/translate'

/**
 * パスワードの変更。誤りはプロフィールの保存とは分けて、この中 (確認の欄の下と、変更のボタンの下) に出す。
 * ボタンの下の誤りは、ボタンが画面の下端にあると画面の外になるので、そこまで送ってフォーカスを移す。
 * 長さと空欄はブラウザの検証に任せる (理由をその欄に出してくれる)。
 */
export function AccountPasswordForm() {
  useLocale()
  const auth = useAuth()
  const idPrefix = useId()
  const confirmationId = `${idPrefix}-confirmation`
  const [busy, setBusy] = useState(false)
  const [confirmationMismatch, setConfirmationMismatch] = useState(false)
  const [error, setError] = useState<FormResult | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const changePassword = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = event.currentTarget
    const data = new FormData(form)
    const currentPassword = String(data.get('currentPassword') ?? '')
    const newPassword = String(data.get('newPassword') ?? '')
    const confirmation = String(data.get('confirmation') ?? '')
    setNotice(null)
    setError(null)
    if (newPassword !== confirmation) {
      setConfirmationMismatch(true)
      document.getElementById(confirmationId)?.focus()
      return
    }
    setBusy(true)
    try {
      await authClient.changePassword({ currentPassword, newPassword })
      form.reset()
      await auth.reload()
      setNotice(translate('signatureSettings.passwordChanged'))
    } catch (cause) {
      setError({ kind: 'error', message: cause instanceof Error ? cause.message : translate('common.couldNotChangePassword') })
    } finally {
      setBusy(false)
    }
  }

  return (
    <details className="account-password">
      <summary>{translate('common.changePassword')}</summary>
      <form className="account-form" onSubmit={changePassword}>
        <label className="field"><span>{translate('common.currentPassword')}</span><input name="currentPassword" type="password" autoComplete="current-password" required /></label>
        <label className="field"><span>{translate('common.newPasswordAtLeast12Characters')}</span><input name="newPassword" type="password" autoComplete="new-password" minLength={12} required /></label>
        <FormField
          inputId={confirmationId}
          label={translate('common.confirmNewPassword')}
          errorKey={confirmationMismatch ? 'common.theNewPasswordsDoNotMatch' : undefined}
        >
          <input
            {...fieldInputProps(confirmationId, {
              errorKey: confirmationMismatch ? 'common.theNewPasswordsDoNotMatch' : undefined,
            })}
            name="confirmation"
            type="password"
            autoComplete="new-password"
            minLength={12}
            required
            onChange={() => setConfirmationMismatch(false)}
          />
        </FormField>
        <div className="form-submit-row">
          <button type="submit" className="button primary" disabled={busy}>{busy ? translate('signatureSettings.changing') : translate('common.change')}</button>
          {notice && <span className="form-submit-row__status" role="status">{localizeMessage(notice)}</span>}
        </div>
        <FormResultMessage result={error} />
      </form>
    </details>
  )
}
