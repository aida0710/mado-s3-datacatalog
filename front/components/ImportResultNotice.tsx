import { summaryText, type ImportResult, type ImportSummary } from '../lib/jsonFile'
import { localizeMessage } from '../i18n/localizeMessage'
import { useLocale } from '../i18n/useLocale'
import { translate } from '../i18n/translate'
import { DismissibleNotice } from './DismissibleNotice'
import { ImportMessageList } from './ImportMessageList'

interface ImportResultNoticeProps {
  result: ImportResult
  onDismiss: () => void
}

/** 失敗があって、1 件も足しも消しもしなかったか。「取り込みました」と書くと、取り込めたように読めてしまう。 */
function failedEntirely(summary: ImportSummary): boolean {
  return summary.failed.length > 0 && summary.added === 0 && !summary.removed
}

/** 取り込みの結果。見出しの下に置き、失敗は 1 件ずつ並べる。 */
export function ImportResultNotice({ result, onDismiss }: ImportResultNoticeProps) {
  useLocale()
  if (result.kind === 'error') {
    return <DismissibleNotice tone="error" onDismiss={onDismiss}>{localizeMessage(result.message)}</DismissibleNotice>
  }
  const { summary } = result
  const failed = failedEntirely(summary)
  return (
    <DismissibleNotice tone={failed ? 'error' : summary.failed.length > 0 ? 'warning' : 'success'} onDismiss={onDismiss}>
      <p className="import-result__summary">
        {translate(failed ? 'importResultNotice.notImported' : 'importResultNotice.imported', { value0: summaryText(summary) })}
      </p>
      {summary.failed.length > 0 && <ImportMessageList messages={summary.failed} />}
    </DismissibleNotice>
  )
}
