import { effectiveBehavior, type FormState } from '../../lib/connectionFormState'
import { fieldInputProps } from '../formFieldAttributes'
import { useLocale } from '../../i18n/useLocale'
import { translate } from '../../i18n/translate'
import { Choice, ValueChoice } from './Choice'
import { fieldId, type FormSectionProps } from './formSectionProps'

const getCapacityIntervals = () => [
  [21600, translate('connectionForm.6Hours')], [43200, translate('connectionForm.12Hours')], [86400, translate('connectionForm.24Hours')],
  [259200, translate('connectionForm.3Days')], [604800, translate('connectionForm.7Days')],
] as const

/** 前提の設定がオフで使えない行に出す説明。 */
const unavailableHelp = (prerequisiteTitle: string) =>
  translate('connectionForm.unavailableBecauseOff', { value0: prerequisiteTitle })

/**
 * 走査・容量の計測・一覧キャッシュ。容量の計測は走査に、定期計測は計測に乗るので、
 * 前提の下に字下げして並べ、前提がオフの間はチェックを外して選べなくする (戻せば元の選択に戻る)。
 */
export function ConnectionBehaviorFields({ state, dispatch, idPrefix }: FormSectionProps) {
  useLocale()
  const { scanPageSize, capacityTrackingIntervalSeconds, listCacheTtlSec, fieldErrors } = state
  const shown = effectiveBehavior(state)
  const headingId = `${idPrefix}-behavior`
  const ttlId = fieldId(idPrefix, 'listCacheTtlSec')
  return (
    <>
      <h3 id={headingId} className="form-section-heading">{translate('connectionForm.connectionBehavior')}</h3>
      <fieldset className="choice-group" aria-labelledby={headingId}>
        <div className="choice-list">
          <Choice
            control={
              <input
                type="checkbox"
                aria-label={translate('connectionForm.allowDirectoryScans')}
                checked={shown.scanEnabled}
                onChange={e => dispatch({ type: 'setField', field: 'scanEnabled', value: e.target.checked })}
              />
            }
            title={translate('connectionForm.allowDirectoryScans')}
            help={translate('connectionForm.countsObjectsAndTheirTotalSizeUnderA')}
          />
          <ValueChoice
            depth={1}
            control={
              <select
                aria-label={translate('connectionForm.scanPageSize')}
                value={scanPageSize}
                disabled={!shown.scanEnabled}
                onChange={e => dispatch({
                  type: 'setField', field: 'scanPageSize', value: Number(e.target.value) as FormState['scanPageSize'],
                })}
              >
                <option value={100}>{translate('connectionForm.100Items')}</option>
                <option value={250}>{translate('connectionForm.250Items')}</option>
                <option value={500}>{translate('connectionForm.500Items')}</option>
                <option value={1000}>{translate('connectionForm.1000Items')}</option>
              </select>
            }
            title={translate('connectionForm.scanPageSize')}
            help={shown.scanEnabled
              ? translate('connectionForm.objectsFetchedPerS3ListingRequestTheDefault')
              : unavailableHelp(translate('connectionForm.allowDirectoryScans'))}
          />
          <Choice
            depth={1}
            control={
              <input
                type="checkbox"
                aria-label={translate('connectionForm.allowBucketCapacityScans')}
                checked={shown.capacityMetricsEnabled}
                disabled={!shown.scanEnabled}
                onChange={e => dispatch({ type: 'setField', field: 'capacityMetricsEnabled', value: e.target.checked })}
              />
            }
            title={translate('connectionForm.allowBucketCapacityScans')}
            help={shown.scanEnabled
              ? translate('connectionForm.allowsCapacityAndObjectCountsToBeCollected')
              : unavailableHelp(translate('connectionForm.allowDirectoryScans'))}
          />
          <Choice
            depth={2}
            control={
              <input
                type="checkbox"
                aria-label={translate('connectionForm.measureAllBucketsPeriodically')}
                checked={shown.capacityTrackingEnabled}
                disabled={!shown.capacityMetricsEnabled}
                onChange={e => dispatch({ type: 'setField', field: 'capacityTrackingEnabled', value: e.target.checked })}
              />
            }
            title={translate('connectionForm.measureAllBucketsPeriodically')}
            help={shown.capacityMetricsEnabled
              ? translate('connectionForm.recordsCapacityAndObjectCountsForEveryBucket')
              : unavailableHelp(translate(shown.scanEnabled
                ? 'connectionForm.allowBucketCapacityScans'
                : 'connectionForm.allowDirectoryScans'))}
          />
          <ValueChoice
            depth={3}
            control={
              <select
                aria-label={translate('connectionForm.capacityMeasurementInterval')}
                value={capacityTrackingIntervalSeconds}
                disabled={!shown.capacityTrackingEnabled}
                onChange={e => dispatch({
                  type: 'setField', field: 'capacityTrackingIntervalSeconds', value: Number(e.target.value),
                })}
              >
                {getCapacityIntervals().map(([seconds, label]) => <option key={seconds} value={seconds}>{label}</option>)}
              </select>
            }
            title={translate('connectionForm.capacityMeasurementInterval')}
            help={translate('connectionForm.theDefaultIs24HoursTheSameInterval')}
          />
          <ValueChoice
            control={
              <input
                {...fieldInputProps(ttlId, { required: true, errorKey: fieldErrors.listCacheTtlSec })}
                type="number"
                min={1}
                step={1}
                aria-label={translate('connectionForm.listingCacheLifetimeInSeconds')}
                value={listCacheTtlSec}
                onChange={e => dispatch({ type: 'setField', field: 'listCacheTtlSec', value: e.target.value })}
              />
            }
            title={translate('connectionForm.listingCacheLifetimeSeconds')}
            help={translate('connectionForm.default8640024HoursHowLongTheServer')}
            error={fieldErrors.listCacheTtlSec && { inputId: ttlId, key: fieldErrors.listCacheTtlSec }}
          />
        </div>
      </fieldset>
    </>
  )
}
