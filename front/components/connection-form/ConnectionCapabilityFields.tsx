import type { Capability } from '../../lib/api/types'
import { blockingPrerequisite, capabilityDepth, effectiveCapabilities } from '../../lib/connectionFormState'
import { CAPABILITY_UI } from '../../i18n/connectionOptions'
import { useLocale } from '../../i18n/useLocale'
import { translate } from '../../i18n/translate'
import { Choice } from './Choice'
import type { FormSectionProps } from './formSectionProps'

const capabilityLabel = (key: Capability) => CAPABILITY_UI.find(option => option.key === key)?.label ?? key

/**
 * この接続で許可する操作。認証のあるツールではないのでアクセス制御ではなく誤操作の防止 —
 * Deep Archive のように「一覧は見たいが本体には触りたくない」接続で危険な導線を閉じるためのもの。
 * UI で隠すだけでなく API 側も 403 で止める。
 * 前提の操作 (一覧など) の下に字下げして並べ、前提がオフの間はチェックを外して選べなくする。
 */
export function ConnectionCapabilityFields({ state, dispatch, idPrefix }: FormSectionProps) {
  useLocale()
  const { capabilities } = state
  const shown = effectiveCapabilities(capabilities)
  const headingId = `${idPrefix}-capabilities`
  return (
    <>
      <h3 id={headingId} className="form-section-heading">{translate('connectionForm.allowedOperations')}</h3>
      <fieldset className="choice-group" aria-labelledby={headingId}>
        <p className="muted">{translate('connectionForm.disablingAnOperationHidesItFromTheUi')}</p>
        <div className="choice-list">
          {CAPABILITY_UI.map(({ key, label, help }) => {
            const blockedBy = blockingPrerequisite(capabilities, key)
            return (
              <Choice
                key={key}
                depth={capabilityDepth(key)}
                control={
                  <input
                    type="checkbox"
                    aria-label={label}
                    checked={shown[key]}
                    disabled={blockedBy !== null}
                    onChange={e => dispatch({ type: 'toggleCapability', cap: key, value: e.target.checked })}
                  />
                }
                title={label}
                help={blockedBy === null
                  ? help
                  : translate('connectionForm.unavailableBecauseOff', { value0: capabilityLabel(blockedBy) })}
              />
            )
          })}
        </div>
      </fieldset>
    </>
  )
}
