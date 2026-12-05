import { useLocale } from '../../i18n/useLocale'
import { translate } from '../../i18n/translate'
import { Choice } from './Choice'
import type { FormSectionProps } from './formSectionProps'

/** S3 互換の実装の違いに合わせる設定 (Path-style URL と ListObjects のバージョン)。 */
export function ConnectionCompatibilityFields({ state, dispatch, idPrefix }: FormSectionProps) {
  useLocale()
  const { forcePathStyle, listObjectsVersion } = state
  // ラジオの組はフォームごとに名前を分ける。同じ画面に接続のフォームが 2 つあると、選択がぶつかるため。
  const listObjectsVersionName = `${idPrefix}-listObjectsVersion`
  return (
    <>
      <h3 className="form-section-heading">{translate('connectionForm.compatibility')}</h3>
      {/* Path-style URL: 単一の選択肢として ListObjects と同じ構造で扱う。 */}
      <fieldset className="choice-group">
        <legend>Path-style URL</legend>
        <div className="choice-list">
          <Choice
            control={
              <input
                type="checkbox"
                aria-label={translate('connectionForm.usePathStyleUrls')}
                checked={forcePathStyle}
                onChange={e => dispatch({ type: 'setField', field: 'forcePathStyle', value: e.target.checked })}
              />
            }
            title={translate('connectionForm.usePathStyleUrls')}
            help={translate('connectionForm.minIoAndSelfHostedS3CompatibleServers')}
          />
        </div>
      </fieldset>

      {/* ListObjects API バージョン: V2 を理解しないサーバ
          (V1 only の S3 互換実装) は v1 を選ぶ。 */}
      <fieldset className="choice-group">
        <legend>{translate('common.listObjectsApiVersion')}</legend>
        <div className="choice-list">
          <Choice
            control={
              <input
                type="radio"
                name={listObjectsVersionName}
                value="v2"
                aria-label="ListObjects v2"
                checked={listObjectsVersion === 'v2'}
                onChange={() => dispatch({ type: 'setField', field: 'listObjectsVersion', value: 'v2' })}
              />
            }
            title="v2"
            help={translate('connectionForm.forModernImplementationsSuchAsAwsS3Cloudflare')}
          />
          <Choice
            control={
              <input
                type="radio"
                name={listObjectsVersionName}
                value="v1"
                aria-label="ListObjects v1"
                checked={listObjectsVersion === 'v1'}
                onChange={() => dispatch({ type: 'setField', field: 'listObjectsVersion', value: 'v1' })}
              />
            }
            title="v1"
            help={translate('connectionForm.forOlderS3CompatibleServersWithoutListObjects')}
          />
        </div>
      </fieldset>
    </>
  )
}
