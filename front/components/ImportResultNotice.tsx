import { summaryText, type ImportResult } from '../lib/jsonFile'
import { localizeMessage } from '../i18n/localizeMessage'
import { useLocale } from '../i18n/useLocale'
import { translate } from '../i18n/translate'
import { DismissibleNotice } from './DismissibleNotice'

// 最初から見せる失敗の数。残りは「ほか n 件」を開くと見える。
const VISIBLE_FAILURE_COUNT = 3

interface ImportResultNoticeProps {
  result: ImportResult
  onDismiss: () => void
}

/** 失敗の一覧。同じ文の失敗が並ぶこともあるので、key は位置で付ける。 */
function FailureList({ messages, offset }: { messages: string[]; offset: number }) {
  return (
    <ul className="import-result__failures">
      {messages.map((message, index) => <li key={offset + index}>{message}</li>)}
    </ul>
  )
}

/** 取り込みの結果。見出しの下に置き、失敗は 1 件ずつ並べる。 */
export function ImportResultNotice({ result, onDismiss }: ImportResultNoticeProps) {
  useLocale()
  if (result.kind === 'error') {
    return <DismissibleNotice tone="error" onDismiss={onDismiss}>{localizeMessage(result.message)}</DismissibleNotice>
  }
  const { summary } = result
  const failures = summary.failed.map(message => localizeMessage(message))
  const hidden = failures.slice(VISIBLE_FAILURE_COUNT)
  return (
    <DismissibleNotice tone={failures.length > 0 ? 'warning' : 'success'} onDismiss={onDismiss}>
      <p className="import-result__summary">{translate('importResultNotice.imported', { value0: summaryText(summary) })}</p>
      {failures.length > 0 && <FailureList messages={failures.slice(0, VISIBLE_FAILURE_COUNT)} offset={0} />}
      {hidden.length > 0 && (
        <details className="import-result__more">
          <summary>{translate('importResultNotice.andMore', { value0: hidden.length })}</summary>
          <FailureList messages={hidden} offset={VISIBLE_FAILURE_COUNT} />
        </details>
      )}
    </DismissibleNotice>
  )
}
