import type { Connection } from '../../lib/api/types'
import type { FormState } from '../../lib/connectionFormState'
import { PROVIDER_LABELS } from '../../i18n/connectionOptions'
import { translate } from '../../i18n/translate'

// 接続のフォームの選択肢の名前。選ぶ欄と、閉じた節の要約 (connectionSectionSummaries) で同じ言葉を出す。

export const getScanPageSizes = (): ReadonlyArray<readonly [FormState['scanPageSize'], string]> => [
  [100, translate('connectionForm.100Items')], [250, translate('connectionForm.250Items')],
  [500, translate('connectionForm.500Items')], [1000, translate('connectionForm.1000Items')],
]

export const getCapacityIntervals = (): ReadonlyArray<readonly [number, string]> => [
  [21600, translate('connectionForm.6Hours')], [43200, translate('connectionForm.12Hours')], [86400, translate('connectionForm.24Hours')],
  [259200, translate('connectionForm.3Days')], [604800, translate('connectionForm.7Days')],
]

/** プロバイダを自動判定に任せているときの名前。保存済みの接続は今の判定の結果を添える。 */
export function autoDetectedProviderLabel(current: Connection | null): string {
  return current
    ? translate('connectionForm.autoDetectAs', { value0: PROVIDER_LABELS[current.pricing.provider] })
    : translate('connectionForm.autoDetectFromEndpoint')
}
