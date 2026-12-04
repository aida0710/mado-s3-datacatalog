import type { ContentCapability } from '../lib/previewAccess'
import { useLocale } from '../i18n/useLocale'
import { translate } from '../i18n/translate'

/**
 * 接続の権限でプレビューが閉じられているときの理由。ドロワーとピン留めのカードで同じ文を出す。
 * 無言で空にすると「壊れている」と誤解されるため。
 */
export function PreviewDisabledNotice({ capability }: { capability: ContentCapability }) {
  useLocale()
  return (
    <p className="muted">
      {translate('previewDisabledNotice.operationDisabled', {
        value0: capability === 'archive'
          ? translate('previewDisabledNotice.openingArchives')
          : translate('previewDisabledNotice.filePreviews'),
      })}
    </p>
  )
}
