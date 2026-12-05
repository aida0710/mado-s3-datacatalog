import type { ConnectionCheckState } from '../../lib/useConnectionCheck'
import { useLocale } from '../../i18n/useLocale'
import { translate } from '../../i18n/translate'
import { describeCheckFailure } from './connectionCheckFailure'

/** 確認の結果の文。確認中・つながった・つながらなかったを出す。いまの入力を確かめた結果でなければ何も出さない。 */
function ConnectionCheckMessage({ check, inputKey }: { check: ConnectionCheckState; inputKey: string }) {
  if (check.status === 'idle' || check.inputKey !== inputKey) return null
  if (check.status === 'checking') {
    return <p className="connection-check__status muted" role="status">{translate('connectionCheckPanel.checking')}</p>
  }
  if (check.status === 'done' && check.result.ok) {
    return (
      <p className="notice success" role="status">
        {translate('connectionCheckPanel.connected', { value0: check.result.bucketCount })}
      </p>
    )
  }
  const failure = describeCheckFailure(check, inputKey)
  return failure && (
    <p className="notice error" role="alert">
      <span>
        {failure.title}
        <span className="notice-detail mono">{failure.detail}</span>
      </span>
    </p>
  )
}

interface ConnectionCheckPanelProps {
  check: ConnectionCheckState
  /** いまの入力。これと同じ値を確かめた結果だけを出す。 */
  inputKey: string
  onCheck: () => void
  disabled: boolean
}

/** 保存の前に、入れたエンドポイントと鍵でストレージにつながるかを確かめるボタンと結果。 */
export function ConnectionCheckPanel({ check, inputKey, onCheck, disabled }: ConnectionCheckPanelProps) {
  useLocale()
  return (
    <div className="connection-check">
      <div className="connection-check__row">
        <button
          type="button"
          className="button"
          onClick={onCheck}
          disabled={disabled || check.status === 'checking'}
        >
          {translate('connectionCheckPanel.checkConnection')}
        </button>
        <small className="muted">{translate('connectionCheckPanel.triesListingBucketsOnce')}</small>
      </div>
      <ConnectionCheckMessage check={check} inputKey={inputKey} />
    </div>
  )
}
