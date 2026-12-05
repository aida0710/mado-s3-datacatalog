import { useRef, type MouseEvent } from 'react'
import type { ConnectionAccessUser } from '../../lib/api/types'
import { moveKeyboardFocusPast } from '../../lib/moveKeyboardFocusPast'
import { useSearchableSelection } from '../../lib/useSearchableSelection'
import { useLocale } from '../../i18n/useLocale'
import { translate } from '../../i18n/translate'
import { SelectedChips } from '../SelectedChips'

interface Props {
  users: ConnectionAccessUser[]
  selectedIds: string[]
  onToggle: (userId: string, value: boolean) => void
  onClear: () => void
}

const userTitle = (user: ConnectionAccessUser) =>
  user.status === 'disabled' ? `${user.displayName}${translate('connectionForm.disabled')}` : user.displayName
const userDetail = (user: ConnectionAccessUser) => user.username ?? user.email ?? user.id
const userSearchText = (user: ConnectionAccessUser) => `${user.displayName} ${user.username ?? ''} ${user.email ?? ''}`

/**
 * ホワイトリストで接続を使えるユーザーを選ぶ欄。選んだ人を札で上に出し、検索欄と高さを決めた一覧で選ぶ。
 * 人数が増えてもフォームが人数の分だけ伸びないようにする。絞り込み方は Access Tokens の接続の選び方と同じ。
 */
export function AllowlistUserPicker({ users, selectedIds, onToggle, onClear }: Props) {
  useLocale()
  const { searchInputProps, matches, selectedChoices } = useSearchableSelection({
    choices: users, selectedIds, searchTextOf: userSearchText,
  })
  const selectionSummary = useRef<HTMLDivElement>(null)
  const clearSelection = (click: MouseEvent<HTMLButtonElement>) => {
    // このボタンも札もまとめて消えるので、キーボードで押したときは選択の要約ごと飛ばして検索欄へ移る。
    if (selectionSummary.current) moveKeyboardFocusPast(selectionSummary.current, click)
    onClear()
  }
  return (
    <div className="allowlist-picker">
      <div className="allowlist-picker__selection" ref={selectionSummary}>
        <div className="allowlist-count">
          <strong>{translate('connectionForm.selectedUserCount', { value0: selectedChoices.length })}</strong>
          {selectedChoices.length > 0 && (
            <button type="button" className="link-button" onClick={clearSelection}>
              {translate('connectionForm.clearSelection')}
            </button>
          )}
        </div>
        {selectedChoices.length > 0 && (
          <SelectedChips
            className="allowlist-picker__chips"
            label={translate('connectionForm.selectedUsers')}
            chips={selectedChoices.map(user => ({ id: user.id, name: userTitle(user) }))}
            removeLabel={name => translate('connectionForm.removeUser', { value0: name })}
            onRemove={userId => onToggle(userId, false)}
          />
        )}
      </div>
      <input type="search" className="allowlist-picker__search" {...searchInputProps}
        placeholder={translate('connectionForm.searchByNameOrUsername')} aria-label={translate('connectionForm.searchUsers')} />
      <div className="allowlist-picker__list" role="group" aria-label={translate('connectionForm.userList')}>
        {matches.map(user => (
          <label className="allowlist-picker__option" key={user.id}>
            <input
              type="checkbox"
              aria-label={translate('connectionForm.allow', { value0: user.displayName })}
              checked={selectedIds.includes(user.id)}
              onChange={event => onToggle(user.id, event.target.checked)}
            />
            <span>{userTitle(user)}<small>{userDetail(user)}</small></span>
          </label>
        ))}
        {matches.length === 0 && <p className="muted allowlist-picker__empty">{translate('connectionForm.noMatchingUsers')}</p>}
      </div>
      <p className="muted allowlist-picker__total">{translate('connectionForm.totalUserCount', { value0: users.length })}</p>
    </div>
  )
}
