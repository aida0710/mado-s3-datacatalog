import { useState } from 'react'
import { LogOut } from 'lucide-react'
import { useAuth } from '../lib/auth-context'
import { AccountPasswordForm } from './AccountPasswordForm'
import { AccountProfileForm } from './AccountProfileForm'
import { SettingsSectionHeader } from './SettingsSectionHeader'
import { localizeMessage } from '../i18n/localizeMessage'
import { useLocale } from '../i18n/useLocale'
import { translate } from '../i18n/translate'

/** Account の画面: プロフィールと署名、パスワードの変更、サインアウト。 */
export function SignatureSettings() {
  useLocale()
  const auth = useAuth()
  const [loggingOut, setLoggingOut] = useState(false)
  const [logoutError, setLogoutError] = useState<string | null>(null)

  const logout = async () => {
    setLoggingOut(true)
    setLogoutError(null)
    try {
      await auth.logout()
    } catch (cause) {
      setLogoutError(cause instanceof Error ? cause.message : translate('common.couldNotSignOut'))
    } finally {
      setLoggingOut(false)
    }
  }

  return (
    <section className="account-settings settings-column">
      <SettingsSectionHeader title={translate('signatureSettings.manageAccountAndSignature')} />
      <AccountProfileForm />
      {auth.user?.authMethods.includes('local') && <AccountPasswordForm />}
      <div className="account-signout">
        <button type="button" className="button" onClick={() => void logout()} disabled={loggingOut}>
          <LogOut size={14} aria-hidden="true" />
          {loggingOut ? translate('signatureSettings.signingOut') : translate('common.signOut')}
        </button>
        {logoutError && <p className="notice error" role="alert">{localizeMessage(logoutError)}</p>}
      </div>
    </section>
  )
}
