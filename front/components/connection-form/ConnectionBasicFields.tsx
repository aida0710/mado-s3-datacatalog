import type { ChangeEvent } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import type { Connection } from '../../lib/api/types'
import { FormField } from '../FormField'
import { fieldInputProps } from '../formFieldAttributes'
import { useLocale } from '../../i18n/useLocale'
import { translate } from '../../i18n/translate'
import { fieldId, type FormSectionProps } from './formSectionProps'

/** この区切りの文字の欄。 */
type TextField = 'name' | 'endpoint' | 'region' | 'accessKeyId' | 'secretAccessKey'

interface ConnectionBasicFieldsProps extends FormSectionProps {
  /** 編集中の接続。null は新しい接続で、鍵の二つも必須になる。 */
  current: Connection | null
}

/**
 * 編集のときのアクセスキーIDの欄の案内。今のキーの伏せ字があれば添える。
 * API は接続を管理できない人に伏せ字を返さない (null) ので、そのときは案内だけにする。
 */
function accessKeyPlaceholder(current: Connection | null): string {
  if (current === null) return ''
  if (current.accessKeyIdMasked === null) return translate('connectionForm.leaveBlankToKeepUnchanged2')
  return translate('connectionForm.leaveBlankToKeepUnchanged', { value0: current.accessKeyIdMasked })
}

/** 接続の名前・接続先 (エンドポイント・リージョン) と、認証情報 (鍵) の入力欄。 */
export function ConnectionBasicFields({ state, dispatch, idPrefix, current }: ConnectionBasicFieldsProps) {
  useLocale()
  const { fieldErrors, showSecret } = state
  const keysRequired = current === null
  const textInputProps = (field: TextField, required: boolean) => ({
    ...fieldInputProps(fieldId(idPrefix, field), { required, errorKey: fieldErrors[field] }),
    value: state[field],
    onChange: (event: ChangeEvent<HTMLInputElement>) =>
      dispatch({ type: 'setField', field, value: event.target.value }),
    autoComplete: 'off',
    spellCheck: false,
  })

  return (
    <>
      <h3 className="form-section-heading">{translate('connectionForm.basicInformation')}</h3>
      <FormField
        inputId={fieldId(idPrefix, 'name')}
        label={translate('common.name')}
        required
        errorKey={fieldErrors.name}
      >
        <input {...textInputProps('name', true)} placeholder={translate('connectionForm.eGProduction')} />
      </FormField>
      <FormField
        inputId={fieldId(idPrefix, 'endpoint')}
        label={translate('connectionForm.endpoint')}
        required
        errorKey={fieldErrors.endpoint}
      >
        <input {...textInputProps('endpoint', true)} type="url" placeholder="https://s3.example.com" />
      </FormField>
      <FormField
        inputId={fieldId(idPrefix, 'region')}
        label={translate('connectionForm.region')}
        required
        errorKey={fieldErrors.region}
      >
        <input {...textInputProps('region', true)} placeholder="auto" />
      </FormField>

      <h3 className="form-section-heading">{translate('connectionForm.credentials')}</h3>
      <FormField
        inputId={fieldId(idPrefix, 'accessKeyId')}
        label={translate('connectionForm.accessKeyId')}
        required={keysRequired}
        errorKey={fieldErrors.accessKeyId}
      >
        <input
          {...textInputProps('accessKeyId', keysRequired)}
          placeholder={accessKeyPlaceholder(current)}
        />
      </FormField>
      <FormField
        inputId={fieldId(idPrefix, 'secretAccessKey')}
        label={translate('connectionForm.secretAccessKey')}
        required={keysRequired}
        errorKey={fieldErrors.secretAccessKey}
      >
        <div className="input-with-button">
          <input
            {...textInputProps('secretAccessKey', keysRequired)}
            type={showSecret ? 'text' : 'password'}
            placeholder={current ? translate('connectionForm.leaveBlankToKeepUnchanged2') : ''}
          />
          <button
            type="button"
            className="button"
            onClick={() => dispatch({ type: 'setField', field: 'showSecret', value: !showSecret })}
            aria-label={showSecret ? translate('connectionForm.hideSecret') : translate('connectionForm.showSecret')}
          >
            {showSecret ? <EyeOff size={14} aria-hidden="true" /> : <Eye size={14} aria-hidden="true" />}
            {showSecret ? translate('connectionForm.hide') : translate('common.show')}
          </button>
        </div>
      </FormField>
    </>
  )
}
