import type { Connection } from '../../lib/api/types'
import { effectiveBehavior, type FormState } from '../../lib/connectionFormState'
import { fmtCount } from '../../lib/format'
import { PROVIDER_LABELS } from '../../i18n/connectionOptions'
import { translate } from '../../i18n/translate'
import { autoDetectedProviderLabel, getCapacityIntervals, getScanPageSizes } from './optionLabels'

// 畳んだ節 (この接続の動作・転送の見積もり) の見出しの下に出す、今の設定の一行。
// 開かなくても何が入っているかが分かるように、フォームの今の値 (保存前の変更を含む) から作る。

const SUMMARY_SEPARATOR = ' · '

const optionLabel = <Value>(options: ReadonlyArray<readonly [Value, string]>, value: Value) =>
  options.find(([optionValue]) => optionValue === value)?.[1] ?? String(value)

const DIGITS_ONLY = /^\d+$/

/** 欄に入れた秒数を、ほかの件数と同じ桁区切りで書く。入力の途中で数字だけでない間は、入れたとおりに出す。 */
const secondsText = (text: string) => (DIGITS_ONLY.test(text) ? fmtCount(Number(text)) : text)

export function behaviorSummary(state: FormState): string {
  const shown = effectiveBehavior(state)
  const listCacheTtl = state.listCacheTtlSec.trim()
  return [
    shown.scanEnabled
      ? translate('connectionForm.summaryScanAllowed', { value0: optionLabel(getScanPageSizes(), state.scanPageSize) })
      : translate('connectionForm.summaryScanNotAllowed'),
    translate(shown.capacityMetricsEnabled
      ? 'connectionForm.summaryCapacityScansAllowed'
      : 'connectionForm.summaryCapacityScansNotAllowed'),
    shown.capacityTrackingEnabled
      ? translate('connectionForm.summaryTrackingEvery', {
          value0: optionLabel(getCapacityIntervals(), state.capacityTrackingIntervalSeconds),
        })
      : translate('connectionForm.summaryTrackingOff'),
    // 欄を空にしている間 (入力の途中) は、秒数の無い「一覧キャッシュ: 秒」を出さない。
    listCacheTtl === '' ? null : translate('connectionForm.summaryListCache', { value0: secondsText(listCacheTtl) }),
  ].filter(part => part !== null).join(SUMMARY_SEPARATOR)
}

export function pricingSummary(state: FormState, current: Connection | null): string {
  const provider = state.pricingProvider ? PROVIDER_LABELS[state.pricingProvider] : autoDetectedProviderLabel(current)
  const profileValues = [state.pricingReadMbps, state.pricingWriteMbps, state.pricingInstability, state.pricingCapacityTb]
  const usesProviderDefaults = profileValues.every(value => value.trim() === '')
  return [
    translate('connectionForm.summaryProvider', { value0: provider }),
    translate(usesProviderDefaults ? 'connectionForm.summaryProviderDefaults' : 'connectionForm.summaryCustomValues'),
    translate(state.pricingStoragePerGbMonth.trim() === ''
      ? 'connectionForm.summaryCatalogPrice'
      : 'connectionForm.summaryPriceOverridden'),
  ].join(SUMMARY_SEPARATOR)
}
