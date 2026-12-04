import type { ContentCapability } from '../lib/previewAccess'
import { useCanManageConnections } from '../lib/useCanManageConnections'
import { useLocale } from '../i18n/useLocale'
import { translate } from '../i18n/translate'

/**
 * 接続の権限でプレビューが閉じられているときの理由。ドロワーとピン留めのカードで同じ文を出す。
 * 無言で空にすると「壊れている」と誤解されるため。
 * 設定の場所は、変えられる人 (接続を管理できる人) にだけ書く。
 */
export function PreviewDisabledNotice({ capability }: { capability: ContentCapability }) {
  useLocale()
  const canManageConnections = useCanManageConnections()
  return (
    <p className="muted">
      {translate(canManageConnections ? 'previewDisabledNotice.operationDisabledChangeInSettings' : 'previewDisabledNotice.operationDisabled', {
        value0: capability === 'archive'
          ? translate('previewDisabledNotice.openingArchives')
          : translate('previewDisabledNotice.filePreviews'),
      })}
    </p>
  )
}
