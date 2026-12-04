import type { ReactNode } from 'react'
import { useLocale } from '../i18n/useLocale'
import { translate } from '../i18n/translate'
import type { PlainMessageKey } from '../i18n/plainMessageKey'
import { fieldErrorId, fieldHelpId } from './formFieldAttributes'

interface FormFieldProps {
  /** 中の入力欄の id。ラベルと説明・誤りの文をこれで結びつける。 */
  inputId: string
  label: ReactNode
  /** 必須の印をラベルに付ける。読み上げには入力欄の aria-required で伝えるので、印は読ませない。 */
  required?: boolean
  /** 欄の下にいつも出す説明 (使える文字など)。 */
  help?: ReactNode
  /** 欄の下に出す誤り。 */
  errorKey?: PlainMessageKey
  children: ReactNode
}

/** ラベル・入力欄・説明・誤りの一組。誤りはその欄の真下に出し、どこを直せばよいかを示す。 */
export function FormField({ inputId, label, required = false, help, errorKey, children }: FormFieldProps) {
  useLocale()
  return (
    <div className="field">
      <label htmlFor={inputId}>
        {label}
        {required && <span className="required field-required" aria-hidden="true">{translate('formField.required')}</span>}
      </label>
      {children}
      {help && <small className="muted" id={fieldHelpId(inputId)}>{help}</small>}
      {errorKey && <small className="field-error" id={fieldErrorId(inputId)}>{translate(errorKey)}</small>}
    </div>
  )
}
