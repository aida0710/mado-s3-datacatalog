import { Link } from 'react-router-dom'
import { useHasPermission } from '../../lib/useHasPermission'
import { useLocale } from '../../i18n/useLocale'
import { translate } from '../../i18n/translate'

interface Props {
  connectionId: string
  className?: string
}

/**
 * 接続の設定を開くリンク。接続を管理できる人にだけ出す (ほかの人は開いても何も直せない)。
 * 接続の設定で止められている・接続の設定が誤っている、と書いた文の隣に置く。
 */
export function ConnectionSettingsLink({ connectionId, className }: Props) {
  useLocale()
  const canManageConnections = useHasPermission('connections:manage')
  if (!canManageConnections) return null
  return (
    <Link className={className} to={`/settings/connections/${encodeURIComponent(connectionId)}`}>
      {translate('connectionSettingsLink.openConnectionSettings')}
    </Link>
  )
}
