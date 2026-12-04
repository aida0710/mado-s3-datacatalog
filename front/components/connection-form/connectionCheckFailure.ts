import type { ConnectionCheckState } from '../../lib/useConnectionCheck'
import { localizeMessage } from '../../i18n/localizeMessage'
import { translate } from '../../i18n/translate'

/**
 * いまの入力を確かめてつながらなかったときの、見出しと詳しい文。つながった・未確認・確認中は null。
 * 詳しい文は API の英語 (鍵の拒否・届かないなどの理由が書いてある) をそのまま出し、画面では訳さない。
 */
export function describeCheckFailure(check: ConnectionCheckState, inputKey: string): { title: string; detail: string } | null {
  if (check.status === 'idle' || check.status === 'checking' || check.inputKey !== inputKey) return null
  if (check.status === 'requestFailed') {
    return { title: translate('connectionCheckPanel.couldNotCheck'), detail: localizeMessage(check.message) }
  }
  if (check.result.ok) return null
  return { title: translate('connectionCheckPanel.couldNotConnect'), detail: check.result.message }
}
