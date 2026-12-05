import type { Connection, Provider, StorageClassKey } from '../../lib/api/types'
import { changesPricingRates, type ValidatedField } from '../../lib/connectionFormState'
import { fieldInputProps } from '../formFieldAttributes'
import { PROVIDER_LABELS, STORAGE_CLASS_OPTIONS } from '../../i18n/connectionOptions'
import { useLocale } from '../../i18n/useLocale'
import { translate } from '../../i18n/translate'
import { ValueChoice } from './Choice'
import { CollapsibleFormSection } from './CollapsibleFormSection'
import { pricingSummary } from './connectionSectionSummaries'
import { fieldId, type FormSectionProps } from './formSectionProps'
import { autoDetectedProviderLabel } from './optionLabels'

interface ConnectionPricingFieldsProps extends FormSectionProps {
  /** 編集中の接続。null は新しい接続で、保存済みの単価がまだ無い。 */
  current: Connection | null
}

/** 数を入れる見積もりの欄。空欄はプロバイダの既定などに従う。 */
type PricingNumberField = Extract<ValidatedField,
  'pricingReadMbps' | 'pricingWriteMbps' | 'pricingInstability' | 'pricingCapacityTb' | 'pricingStoragePerGbMonth'>

/** 保存済みの単価の説明。選んでいるプロバイダ・クラスではなく、保存した設定で計算した値。 */
function savedRatesText(pricing: Connection['pricing']): string {
  if (!pricing.ratesResolved) {
    return translate('connectionForm.pricingForRegionIsNotAvailableInThe', {
      value0: pricing.region ?? translate('connectionForm.unknown'),
    }) + translate('connectionForm.theCostIsDisplayedAs0WhichDoes')
  }
  const rates = pricing.effective
  if (rates.storagePerGbMonth === null) return translate('connectionForm.thisConnectionIsTreatedAsHavingNoCost')
  return [
    translate('connectionForm.storagePrice', {
      value0: rates.storagePerGbMonth, value1: rates.putPer1000, value2: rates.retrievalPerGb,
    }),
    rates.minDurationDays > 0 ? translate('connectionForm.minimumRetentionDays', { value0: rates.minDurationDays }) : '',
    rates.storageRateSource === 'proxy' ? translate('connectionForm.storagePriceIsAnEstimate') : '',
    rates.storageRateSource === 'manual' ? translate('connectionForm.manuallyMaintainedUpdatePricingDoesNotChangeIt') : '',
    rates.storageRateSource === 'override' ? translate('connectionForm.priceOverriddenForThisConnection') : '',
  ].join('')
}

/**
 * 転送見積もりのプロファイル (spec: 2026-08-22-transfer-estimate-design.md)。新しい接続でも同じ項目を出す。
 * 触らなくても見積もりは出るので、節は閉じておき、見出しの下に今の設定を要約して出す。
 */
export function ConnectionPricingFields({ state, dispatch, idPrefix, current }: ConnectionPricingFieldsProps) {
  useLocale()
  const { pricingProvider, pricingStorageClass, fieldErrors } = state
  const headingId = `${idPrefix}-pricing`
  // ストレージクラスは AWS だけの区別。自動判定のときは、保存済みの判定が AWS なら出す。
  const resolvedProvider = pricingProvider || current?.pricing.provider
  /** 数の欄の一行 (ValueChoice) に渡すもの。title は欄の名前にも使う。 */
  const numberRow = (
    field: PricingNumberField,
    { title, min, step, placeholder }: { title: string; min: number; step?: number; placeholder: string },
  ) => {
    const inputId = fieldId(idPrefix, field)
    return {
      title,
      control: (
        <input
          {...fieldInputProps(inputId, { errorKey: fieldErrors[field] })}
          type="number"
          min={min}
          step={step}
          placeholder={placeholder}
          aria-label={title}
          value={state[field]}
          onChange={e => dispatch({ type: 'setField', field, value: e.target.value })}
        />
      ),
      error: fieldErrors[field] && { inputId, key: fieldErrors[field] },
    }
  }
  const providerDefault = translate('connectionForm.providerDefault')

  return (
    <CollapsibleFormSection
      headingId={headingId}
      title={translate('connectionForm.transferEstimate')}
      summary={pricingSummary(state, current)}
    >
      <fieldset className="choice-group" aria-labelledby={headingId}>
        <p className="muted">{translate('connectionForm.usedByDirectorySummaryTransferEstimateEstimatesAre')}</p>
        <div className="choice-list">
          <ValueChoice
            control={
              <select
                aria-label={translate('connectionForm.provider')}
                value={pricingProvider}
                onChange={e => dispatch({ type: 'setField', field: 'pricingProvider', value: e.target.value as Provider | '' })}
              >
                <option value="">{autoDetectedProviderLabel(current)}</option>
                {(Object.keys(PROVIDER_LABELS) as Provider[]).map(provider => (
                  <option key={provider} value={provider}>{PROVIDER_LABELS[provider]}</option>
                ))}
              </select>
            }
            title={translate('connectionForm.provider')}
            help={translate('connectionForm.pricingMethodByDefaultTheProviderIsInferred')}
          />

          {resolvedProvider === 'aws' && (
            <ValueChoice
              control={
                <select
                  aria-label={translate('connectionForm.storageClass')}
                  value={pricingStorageClass}
                  onChange={e => dispatch({
                    type: 'setField', field: 'pricingStorageClass', value: e.target.value as StorageClassKey,
                  })}
                >
                  {STORAGE_CLASS_OPTIONS.map(option => <option key={option.key} value={option.key}>{option.label}</option>)}
                </select>
              }
              title={translate('connectionForm.storageClass')}
              help={STORAGE_CLASS_OPTIONS.find(option => option.key === pricingStorageClass)?.help}
            />
          )}

          <ValueChoice
            {...numberRow('pricingReadMbps', {
              title: translate('connectionForm.readBandwidthMbS'), min: 1, placeholder: providerDefault,
            })}
            help={translate('connectionForm.speedWhenReadingFromThisConnectionMeasuredValues')}
          />
          <ValueChoice
            {...numberRow('pricingWriteMbps', {
              title: translate('connectionForm.writeBandwidthMbS'), min: 1, placeholder: providerDefault,
            })}
            help={translate('connectionForm.speedWhenWritingToThisConnectionTheSlower')}
          />
          <ValueChoice
            {...numberRow('pricingInstability', {
              title: translate('connectionForm.variability'), min: 0, step: 0.1, placeholder: providerDefault,
            })}
            help={translate('connectionForm.durationUncertaintyAValueOf05Makes')}
          />
          <ValueChoice
            {...numberRow('pricingCapacityTb', {
              title: translate('connectionForm.capacityTib'), min: 0, step: 1, placeholder: translate('common.notSet'),
            })}
            help={translate('connectionForm.warnsWhenATransferWouldExceedCapacityLeave')}
          />
          <ValueChoice
            {...numberRow('pricingStoragePerGbMonth', {
              title: translate('connectionForm.overrideStoragePriceGbMonth'),
              min: 0,
              step: 0.001,
              placeholder: translate('connectionForm.useCatalogPricing'),
            })}
            help={translate('connectionForm.enterYourActualContractPriceIfAvailableOtherwise')}
          />
        </div>

        {current ? (
          <>
            <p className="muted choice-group__note">
              {translate('connectionForm.savedSettings')}{savedRatesText(current.pricing)}
            </p>
            {changesPricingRates(state, current) && (
              <p className="muted choice-group__note">{translate('connectionForm.changedPricingAppliesAfterSaving')}</p>
            )}
          </>
        ) : (
          <p className="muted choice-group__note">{translate('connectionForm.ratesAppearAfterSaving')}</p>
        )}
      </fieldset>
    </CollapsibleFormSection>
  )
}
