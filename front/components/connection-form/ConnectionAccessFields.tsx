import { useEffect, useState } from 'react'
import { api } from '../../lib/api/client'
import type { ConnectionAccessUser } from '../../lib/api/types'
import { localizeMessage } from '../../i18n/localizeMessage'
import { useLocale } from '../../i18n/useLocale'
import { translate } from '../../i18n/translate'
import { Choice } from './Choice'
import type { FormSectionProps } from './formSectionProps'

/** 誰がこの接続を使えるか (全員かホワイトリストか)。鍵の設定とは別の区切りとして見出しを付ける。 */
export function ConnectionAccessFields({ state, dispatch, idPrefix }: FormSectionProps) {
  useLocale()
  const { visibilityMode, allowedUserIds } = state
  const [accessUsers, setAccessUsers] = useState<ConnectionAccessUser[]>([])
  const [accessUsersError, setAccessUsersError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    api.listConnectionAccessUsers()
      .then(body => { if (active) setAccessUsers(body.users) })
      .catch(cause => {
        if (active) setAccessUsersError(cause instanceof Error ? cause.message : translate('common.couldNotLoadUsers'))
      })
    return () => { active = false }
  }, [])

  const headingId = `${idPrefix}-access`
  // ラジオの組はフォームごとに名前を分ける。同じ画面に接続のフォームが 2 つあると、選択がぶつかるため。
  const visibilityModeName = `${idPrefix}-visibilityMode`
  return (
    <>
      <h3 id={headingId} className="form-section-heading">{translate('connectionForm.userAccess')}</h3>
      <fieldset className="choice-group" aria-labelledby={headingId}>
        <p className="muted">{translate('connectionForm.connectionsAreNormallyAvailableToEveryoneWithAn')}</p>
        <div className="choice-list">
          <Choice
            control={
              <input
                type="radio"
                name={visibilityModeName}
                aria-label={translate('connectionForm.everyone')}
                checked={visibilityMode === 'public'}
                onChange={() => dispatch({ type: 'setField', field: 'visibilityMode', value: 'public' })}
              />
            }
            title={translate('connectionForm.everyone')}
            help={translate('connectionForm.defaultAllUsersWhoCanSignInCan')}
          />
          <Choice
            control={
              <input
                type="radio"
                name={visibilityModeName}
                aria-label={translate('connectionForm.allowlist')}
                checked={visibilityMode === 'whitelist'}
                onChange={() => dispatch({ type: 'setField', field: 'visibilityMode', value: 'whitelist' })}
              />
            }
            title={translate('connectionForm.allowlist')}
            help={translate('connectionForm.onlyUsersSelectedBelowCanSeeThisConnection')}
          />
        </div>
        {visibilityMode === 'whitelist' && (
          <div className="choice-users" role="group" aria-label={translate('connectionForm.usersAllowedToConnect')}>
            {accessUsersError && <p className="notice error" role="alert">{localizeMessage(accessUsersError)}</p>}
            {!accessUsersError && accessUsers.length === 0 && (
              <p className="muted">{translate('connectionForm.thereAreNoUsersToSelectOnlyConnection')}</p>
            )}
            {accessUsers.length > 0 && (
              <div className="choice-list">
                {accessUsers.map(user => (
                  <Choice
                    key={user.id}
                    control={
                      <input
                        type="checkbox"
                        aria-label={translate('connectionForm.allow', { value0: user.displayName })}
                        checked={allowedUserIds.includes(user.id)}
                        onChange={event => dispatch({
                          type: 'toggleAllowedUser', userId: user.id, value: event.target.checked,
                        })}
                      />
                    }
                    title={<>{user.displayName}{user.status === 'disabled' ? translate('connectionForm.disabled') : ''}</>}
                    help={user.username ?? user.email ?? user.id}
                  />
                ))}
              </div>
            )}
            {allowedUserIds.length === 0 && (
              <p className="muted">{translate('connectionForm.ifNoUsersAreSelectedOnlyConnectionAdministrators')}</p>
            )}
          </div>
        )}
      </fieldset>
    </>
  )
}
