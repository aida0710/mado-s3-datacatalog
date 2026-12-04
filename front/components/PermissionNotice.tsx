import type { InternalApiPermission } from '../../api/shared/access-token-permissions'
import { translateInternalPermission } from '../i18n/translateInternalPermission'
import { useLocale } from '../i18n/useLocale'
import { translate } from '../i18n/translate'

// 権限が無いので操作を出していないことを知らせる。黙って隠すと、操作が無いのか自分に許されていないのかが
// 分からないため。permission には、隠した操作の API が求める権限を渡す (名前はトークンの権限の画面と同じ)。

/** 一覧などを表示だけにしたときに、見出しの下に添える一行。 */
export function ViewOnlyNote({ permission }: { permission: InternalApiPermission }) {
  useLocale()
  return (
    <p className="muted view-only-note">
      {translate('permissionNotice.viewOnly', { value0: translateInternalPermission(permission) })}
    </p>
  )
}

/** 編集の画面を URL から直に開かれたときに、画面の代わりに出す知らせ。 */
export function PermissionRequiredNotice({ permission }: { permission: InternalApiPermission }) {
  useLocale()
  return (
    <p className="notice warning" role="status">
      {translate('permissionNotice.required', { value0: translateInternalPermission(permission) })}
    </p>
  )
}
