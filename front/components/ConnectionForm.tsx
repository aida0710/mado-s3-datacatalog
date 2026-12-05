import { useEffect, useId, useReducer, useState } from 'react'
import { Dialog } from '@mado/design-system/react'
import type { Connection, ConnectionCreateInput, ConnectionUpdateInput } from '../lib/api/types'
import {
  changesConnectionTarget, firstInvalidField, hasUnsavedChanges, initialState, reducer,
  toCheckInput, toCreateInput, toUpdateInput, validateForm, type FieldErrors,
} from '../lib/connectionFormState'
import { connectionCheckInputKey, useConnectionCheck } from '../lib/useConnectionCheck'
import { openEnclosingDetails } from '../lib/openEnclosingDetails'
import { localizeMessage } from '../i18n/localizeMessage'
import { useLocale } from '../i18n/useLocale'
import { translate } from '../i18n/translate'
import { ConnectionAccessFields } from './connection-form/ConnectionAccessFields'
import { ConnectionBasicFields } from './connection-form/ConnectionBasicFields'
import { ConnectionBehaviorFields } from './connection-form/ConnectionBehaviorFields'
import { ConnectionCapabilityFields } from './connection-form/ConnectionCapabilityFields'
import { ConnectionCheckPanel } from './connection-form/ConnectionCheckPanel'
import { describeCheckFailure } from './connection-form/connectionCheckFailure'
import { ConnectionCompatibilityFields } from './connection-form/ConnectionCompatibilityFields'
import { ConnectionPricingFields } from './connection-form/ConnectionPricingFields'
import { fieldId } from './connection-form/formSectionProps'

type Mode =
  | { kind: 'create'; onSubmit: (input: ConnectionCreateInput) => Promise<void> }
  | { kind: 'edit'; current: Connection; onSubmit: (input: ConnectionUpdateInput) => Promise<void> }

interface Props {
  mode: Mode
  onClose: () => void
  /** page = 設定の中に一つの画面として出す。modal = ダイアログに重ねて出す。 */
  presentation?: 'modal' | 'page'
  /** 保存していない変更の有無が変わったとき。離れる前に確かめるのは呼び出し側 (画面の移動を知っている側)。 */
  onDirtyChange?: (dirty: boolean) => void
}

/** 接続の確認に使う欄。確認の前にこれらの誤りだけを出す。 */
const CHECK_TARGET_FIELDS = ['endpoint', 'region', 'accessKeyId', 'secretAccessKey'] as const

export function ConnectionForm({ mode, onClose, presentation = 'modal', onDirtyChange }: Props) {
  useLocale()
  const current = mode.kind === 'edit' ? mode.current : null
  const isEdit = current !== null
  const idPrefix = useId()

  const [state, dispatch] = useReducer(reducer, current, initialState)
  const { check, runCheck } = useConnectionCheck()
  // 保存の前の確認でつながらなかった。設定を見直すか、このまま保存するかを選んでもらう。
  const [saveNeedsConfirmation, setSaveNeedsConfirmation] = useState(false)
  const { saving, error } = state
  const checkInput = toCheckInput(state, current)
  const checkInputKey = connectionCheckInputKey(checkInput)
  const checking = check.status === 'checking'
  const checkFailure = describeCheckFailure(check, checkInputKey)
  const busy = saving || checking

  const dirty = hasUnsavedChanges(state, current)
  useEffect(() => { onDirtyChange?.(dirty) }, [dirty, onDirtyChange])

  const titleId = `${idPrefix}-title`
  const title = isEdit ? translate('connectionForm.editConnection') : translate('common.addConnection')

  /** いちばん上の誤りの欄へ移る (画面の外にあればそこまで送る。閉じた節の中なら節を開く)。誤りが無ければ true。 */
  const focusFirstInvalidField = (fieldErrors: FieldErrors): boolean => {
    const first = firstInvalidField(fieldErrors)
    if (first === null) return true
    const field = document.getElementById(fieldId(idPrefix, first))
    if (field) {
      openEnclosingDetails(field)
      field.focus()
    }
    return false
  }

  const checkConnection = async () => {
    // 確認に使う欄の誤りだけを足して出す。ほかの欄の誤りは、出ていればそのまま残す。
    const allErrors = validateForm(state, isEdit)
    const targetErrors: FieldErrors = {}
    for (const field of CHECK_TARGET_FIELDS) if (allErrors[field]) targetErrors[field] = allErrors[field]
    dispatch({ type: 'setFieldErrors', fieldErrors: { ...state.fieldErrors, ...targetErrors } })
    if (!focusFirstInvalidField(targetErrors)) return
    await runCheck(checkInput)
  }

  const save = async () => {
    setSaveNeedsConfirmation(false)
    dispatch({ type: 'startSave' })
    try {
      if (mode.kind === 'create') await mode.onSubmit(toCreateInput(state))
      else await mode.onSubmit(toUpdateInput(state, mode.current))
      dispatch({ type: 'saveDone' })
    } catch (e) {
      dispatch({ type: 'saveFailed', error: (e as Error).message })
    }
  }

  const submit = async () => {
    const fieldErrors = validateForm(state, isEdit)
    dispatch({ type: 'setFieldErrors', fieldErrors })
    if (!focusFirstInvalidField(fieldErrors)) return
    // つなぎ方を変えたときは、保存の前に一度確かめる (鍵の打ち間違いのまま保存しないように)。
    if (changesConnectionTarget(state, current)) {
      const connected = check.status === 'done' && check.inputKey === checkInputKey && check.result.ok
        ? true
        : await runCheck(checkInput)
      if (!connected) {
        setSaveNeedsConfirmation(true)
        return
      }
    }
    await save()
  }

  const sectionProps = { state, dispatch, idPrefix }
  const fields = (
    <>
      <ConnectionBasicFields {...sectionProps} current={current} />
      <ConnectionCompatibilityFields {...sectionProps} />
      <ConnectionCheckPanel
        check={check}
        inputKey={checkInputKey}
        onCheck={() => void checkConnection()}
        disabled={saving}
      />
      <ConnectionAccessFields {...sectionProps} />
      <ConnectionCapabilityFields {...sectionProps} />
      <ConnectionBehaviorFields {...sectionProps} />
      <ConnectionPricingFields {...sectionProps} current={current} />

      {saveNeedsConfirmation && checkFailure && (
        <div className="notice warning connection-form__save-warning" role="alert">
          <span>
            {translate('connectionForm.couldNotConnectBeforeSaving')}
            <span className="notice-detail mono">{checkFailure.detail}</span>
          </span>
          <button type="button" className="button" onClick={() => void save()} disabled={busy}>
            {translate('connectionForm.saveAnyway')}
          </button>
        </div>
      )}
      {error && <p className="notice error" aria-live="polite">{localizeMessage(error)}</p>}
    </>
  )

  const actions = (
    <>
      <button type="button" className="button" onClick={onClose} disabled={saving}>{translate('common.cancel')}</button>
      <button type="button" className="button primary" onClick={() => void submit()} disabled={busy}>
        {saving ? translate('common.saving') : checking ? translate('connectionCheckPanel.checking') : translate('common.save')}
      </button>
    </>
  )

  if (presentation === 'page') {
    return (
      <section className="connection-form" aria-labelledby={titleId}>
        <div className="section-heading">
          <h2 id={titleId}>{title}</h2>
        </div>
        <div className="connection-form__body">{fields}</div>
        <div className="connection-form__actions">{actions}</div>
      </section>
    )
  }

  return (
    <Dialog
      title={title}
      onClose={onClose}
      closeLabel={translate('common.close')}
      dismissible={!saving}
      size="wide"
      footer={actions}
    >
      <div className="dialog-body connection-form__body">{fields}</div>
    </Dialog>
  )
}
