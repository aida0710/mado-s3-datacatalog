import { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { LogOut } from 'lucide-react'
import { useAuth } from '../lib/auth-context'
import { readSettingsRedirectNotice } from '../lib/settingsRedirectNotice'
import { AccountPasswordForm } from './AccountPasswordForm'
import { AccountProfileForm } from './AccountProfileForm'
import { AccountRoleSummary } from './AccountRoleSummary'
import { DismissibleNotice } from './DismissibleNotice'
import { SettingsSectionHeader } from './SettingsSectionHeader'
import { localizeMessage } from '../i18n/localizeMessage'
import { useLocale } from '../i18n/useLocale'
import { translate } from '../i18n/translate'

/** Account の画面: 自分の権限、プロフィールと署名、パスワードの変更、サインアウト。 */
export function SignatureSettings() {
  useLocale()
  const auth = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const [loggingOut, setLoggingOut] = useState(false)
  const [logoutError, setLogoutError] = useState<string | null>(null)
  // 開こうとした画面 (Access) を開けずにここへ移ってきたら、その理由を出す。
  const [redirectNotice, setRedirectNotice] = useState(() => readSettingsRedirectNotice(location.state))

  // 知らせは読んだら履歴から外し、再読み込みでもう一度出ないようにする。
  useEffect(() => {
    if (location.state) navigate(location.pathname, { replace: true, state: null })
  }, [location.pathname, location.state, navigate])

  const logout = async () => {
    setLoggingOut(true)
    setLogoutError(null)
    try {
      await auth.logout()
      // 次にこの端末でログインした人が、前の人の見ていた画面へ入らないよう、ホームへ移しておく (TopBar と同じ)。
      navigate('/', { replace: true })
    } catch (cause) {
      setLogoutError(cause instanceof Error ? cause.message : translate('common.couldNotSignOut'))
    } finally {
      setLoggingOut(false)
    }
  }

  return (
    <section className="account-settings settings-column">
      <SettingsSectionHeader title={translate('signatureSettings.manageAccountAndSignature')} />
      {redirectNotice && (
        <DismissibleNotice tone="warning" onDismiss={() => setRedirectNotice(null)}>
          {translate('signatureSettings.noPermissionToOpenAccess')}
        </DismissibleNotice>
      )}
      <AccountRoleSummary />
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
