import { useRef, type KeyboardEvent } from 'react'
import { Dialog } from '@mado/design-system/react'
import { InternalPermissionSelector } from './InternalPermissionSelector'
import { TokenConnectionSelector } from './TokenConnectionSelector'
import { TokenExpiryFields } from './TokenExpiryFields'
import { isTemporalInputEscape } from '../lib/temporalInputEscape'
import { useAccessTokenForm } from '../lib/useAccessTokenForm'
import { useNativeDialogClose } from '../lib/useNativeDialogClose'
import { localizeMessage } from '../i18n/localizeMessage'
import { useLocale } from '../i18n/useLocale'
import { translate } from '../i18n/translate'
import type { AccessToken, AccessTokenInput } from '../types/accessTokens'

// 送る前に、アクセストークンの API と同じ長さの上限で止める。
const TOKEN_NAME_MAX_LENGTH = 128
const TOKEN_DESCRIPTION_MAX_LENGTH = 2048

export function AccessTokenFormDialog({ token, onSave, onCancel }: {
  token: AccessToken | null
  onSave: (input: AccessTokenInput) => Promise<void>
  onCancel: () => void
}) {
  useLocale()
  const form = useAccessTokenForm({ token, onSave })
  const formRef = useRef<HTMLFormElement>(null)
  useNativeDialogClose(formRef, onCancel)
  // Esc・閉じるボタン・キャンセルのどれで閉じても、入れたものを黙って捨てない。
  const close = () => {
    if (form.isDirty && !window.confirm(translate('accessTokens.discardChanges'))) return
    onCancel()
  }
  const closeOnTemporalInputEscape = (event: KeyboardEvent<HTMLFormElement>) => {
    if (!isTemporalInputEscape(event)) return
    event.preventDefault()
    close()
  }
  return (
    <Dialog title={translate(token ? 'accessTokens.edit' : 'accessTokens.create')} size="wide"
      onClose={close} closeLabel={translate('common.close')} dismissible={!form.busy}
      footer={<>
        <button className="button" type="button" onClick={close} disabled={form.busy}>{translate('common.cancel')}</button>
        <button className="button primary" type="submit" form="access-token-form" disabled={form.busy}>
          {translate(form.busy ? 'common.loading' : token ? 'common.save' : 'accessTokens.issue')}
        </button>
      </>}>
      <form ref={formRef} id="access-token-form" className="dialog-body access-token-form"
        onSubmit={event => { event.preventDefault(); void form.save() }} onKeyDown={closeOnTemporalInputEscape}>
        <label className="field"><span>{translate('common.name')}</span>
          <input value={form.name} onChange={event => form.setName(event.target.value)} required maxLength={TOKEN_NAME_MAX_LENGTH} disabled={form.busy} autoFocus />
        </label>
        <label className="field"><span>{translate('accessTokens.description')}</span>
          <input value={form.description} onChange={event => form.setDescription(event.target.value)} maxLength={TOKEN_DESCRIPTION_MAX_LENGTH} disabled={form.busy} />
        </label>
        <InternalPermissionSelector selected={form.permissions} onToggle={form.togglePermission} onPreset={form.applyPreset} disabled={form.busy} />
        {form.requiresConnections && <TokenConnectionSelector selected={form.connections} onChange={form.setConnections} disabled={form.busy} />}
        <TokenExpiryFields value={form.expiry} onChange={form.setExpiry} disabled={form.busy} />
        {form.error && <p className="notice error" role="alert">{localizeMessage(form.error)}</p>}
      </form>
    </Dialog>
  )
}
