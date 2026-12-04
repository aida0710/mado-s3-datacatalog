import { useCallback } from 'react'
import { api } from '../lib/api/client'
import { encPath } from '../lib/route'
import { HistoryModal } from './HistoryModal'
import { useLocale } from '../i18n/useLocale'
import { translate } from '../i18n/translate'

interface Props {
  connectionId: string
  bucket: string
  prefix: string
  // README が現在も S3 に存在するなら現在の本文を渡す。一致するバージョンに印を付けるのに使う。
  currentBody: string | null
  /** この接続で README を編集できるか。できるときだけ「このバージョンを編集に読み込む」を出す。 */
  canEdit: boolean
  onClose: () => void
}

// S3 README の編集履歴ダイアログ。
// 取得元と見出しだけがここの責務で、表示は HistoryModal と共通。
export function ReadmeHistoryModal({ connectionId, bucket, prefix, currentBody, canEdit, onClose }: Props) {
  useLocale()
  const loadVersions = useCallback(
    () => api.readmeHistory({ connectionId, bucket, prefix }).then(r => r.versions),
    [connectionId, bucket, prefix],
  )
  const loadVersion = useCallback(
    (id: number) => api.readmeHistoryVersion(connectionId, id),
    [connectionId],
  )
  const editVersionHref = useCallback(
    (versionId: number) =>
      `/storage/${encodeURIComponent(connectionId)}/edit-readme/${encodeURIComponent(bucket)}/${encPath(prefix)}?version=${versionId}`,
    [connectionId, bucket, prefix],
  )
  return (
    <HistoryModal
      title={translate('readmeHistoryModal.readmeHistory')}
      subtitle={`${bucket} / ${prefix || translate('common.bucketRoot')}`}
      currentBody={currentBody}
      editVersionHref={canEdit ? editVersionHref : undefined}
      onClose={onClose}
      loadVersions={loadVersions}
      loadVersion={loadVersion}
    />
  )
}
