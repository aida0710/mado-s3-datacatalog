import type { Connection } from '../lib/api/types'
import { DeleteConfirmDialog } from './DeleteConfirmDialog'
import { TranslatedMessage } from '../i18n/TranslatedMessage'
import { useLocale } from '../i18n/useLocale'
import { translate } from '../i18n/translate'

interface Props {
  connection: Pick<Connection, 'name' | 'endpoint' | 'isDefault'>
  onConfirm: () => Promise<void>
  onCancel: () => void
}

/**
 * 接続の削除の確認。一緒に消えて戻せないもの (README の履歴・お気に入りなど) を先に知らせる。
 * 同じエンドポイントの接続が並ぶこともあるので、名前と一緒にエンドポイントも出して取り違えを防ぐ。
 */
export function ConnectionDeleteConfirm({ connection, onConfirm, onCancel }: Props) {
  useLocale()
  return (
    <DeleteConfirmDialog
      title={translate('common.deleteConnection')}
      onConfirm={onConfirm}
      onCancel={onCancel}
    >
      <TranslatedMessage message="connectionDeleteConfirm.confirm" values={{ value0: <strong className="mono">{connection.name}</strong> }} />
      <span className="delete-confirm__endpoint mono muted">{connection.endpoint}</span>
      <span className="delete-confirm__detail">{translate('connectionDeleteConfirm.relatedDataIsDeleted')}</span>
      {connection.isDefault && (
        <span className="delete-confirm__detail">{translate('connectionDeleteConfirm.storageWillHaveNoDefault')}</span>
      )}
    </DeleteConfirmDialog>
  )
}
