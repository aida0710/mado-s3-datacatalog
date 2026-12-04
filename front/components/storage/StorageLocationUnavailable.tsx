import { Link } from 'react-router-dom'
import { AlertCircle } from 'lucide-react'
import type { ListingFailure } from './listingFailure'
import { useAuth } from '../../lib/auth-context'
import { localizeMessage } from '../../i18n/localizeMessage'
import { useLocale } from '../../i18n/useLocale'
import { translate } from '../../i18n/translate'

interface Props {
  connectionId: string
  failure: ListingFailure
}

// バケット・ディレクトリを開けないとき、README・検索・一覧の代わりに出す 1 つの案内。
// 文は API の文のまま出し、次に行く場所だけを添える: バケットが無ければバケット一覧、
// キーや接続先の問題なら (直せる人にだけ) 接続設定。再試行は置かない (送り直しても直らない)。
export function StorageLocationUnavailable({ connectionId, failure }: Props) {
  useLocale()
  const auth = useAuth()
  const canManageConnections = auth.user?.permissions.includes('connections:manage') ?? false
  return (
    <div className="empty-state storage-location-unavailable" role="alert">
      <p className="storage-location-unavailable-message">
        <AlertCircle size={18} aria-hidden="true" />
        <span>{localizeMessage(failure.message)}</span>
      </p>
      {failure.code === 'bucket_not_found' ? (
        <Link className="button primary" to={`/storage/${encodeURIComponent(connectionId)}/`}>
          {translate('storageLocationUnavailable.backToBuckets')}
        </Link>
      ) : canManageConnections && (
        <Link className="button primary" to={`/settings/connections/${encodeURIComponent(connectionId)}`}>
          {translate('storageLocationUnavailable.openConnectionSettings')}
        </Link>
      )}
    </div>
  )
}
