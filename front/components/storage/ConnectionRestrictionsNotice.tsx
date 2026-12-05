import type { Capabilities } from '../../lib/api/types'
import { useCapabilities } from '../../lib/useCapabilities'
import { ConnectionSettingsLink } from './ConnectionSettingsLink'
import { getIntlLocale } from '../../i18n/locale'
import { useLocale } from '../../i18n/useLocale'
import { translate } from '../../i18n/translate'

/** 一覧の行から使う操作のうち、接続ごとに止められるもの。止められていれば帯に名前を並べる。 */
const LISTING_OPERATIONS = [
  { capability: 'preview', label: () => translate('previewDisabledNotice.filePreviews') },
  { capability: 'download', label: () => translate('connectionRestrictionsNotice.downloads') },
  { capability: 'archive', label: () => translate('previewDisabledNotice.openingArchives') },
] as const satisfies readonly { capability: keyof Capabilities; label: () => string }[]

/**
 * 接続で止められている操作を、一覧の上に 1 回だけ書く帯。
 * 行やメニューは通常の接続と同じ見た目なので、書かないと、ファイルを開いて初めてできないと分かる。
 * 英語は否定の文 (does not allow) にせず「Disabled …: A, B, and C」で受ける。否定の文では or で並べる
 * ことになり、日本語の「A、B、Cが無効」と並べ方 (Intl.ListFormat の type) がそろわないため。
 */
export function ConnectionRestrictionsNotice({ connectionId }: { connectionId: string }) {
  useLocale()
  const capabilities = useCapabilities(connectionId)
  const disabled = LISTING_OPERATIONS.filter(operation => !capabilities[operation.capability])
  if (disabled.length === 0) return null
  const operations = new Intl.ListFormat(getIntlLocale(), { type: 'conjunction' })
    .format(disabled.map(operation => operation.label()))
  return (
    <p className="notice connection-restrictions">
      <span>{translate('connectionRestrictionsNotice.disabledOperations', { value0: operations })}</span>
      <ConnectionSettingsLink connectionId={connectionId} />
    </p>
  )
}
