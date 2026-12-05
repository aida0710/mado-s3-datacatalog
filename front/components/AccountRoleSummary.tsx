import { useAuth } from '../lib/auth-context'
import { roleOption } from '../i18n/userRoleOptions'
import { useLocale } from '../i18n/useLocale'
import { translate } from '../i18n/translate'

/**
 * Account の「権限」: 自分のロールと、そのロールでできること。
 * 操作を断られたり出ていなかったりしたときに、自分の権限のせいだと分かるように出す。
 * 組み込みでないロールは、説明が無いので ID だけを出す。
 */
export function AccountRoleSummary() {
  useLocale()
  const { user } = useAuth()
  if (!user) return null
  return (
    <div className="field readonly-field account-roles">
      <span>{translate('signatureSettings.permissions')}</span>
      {user.roles.length === 0 ? (
        <strong>{translate('signatureSettings.noRole')}</strong>
      ) : (
        <ul className="account-roles__list">
          {user.roles.map(role => {
            const option = roleOption(role)
            return (
              <li key={role}>
                <strong>{option?.label ?? role}</strong>
                {option && <small className="muted">{option.help}</small>}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
