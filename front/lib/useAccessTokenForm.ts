import { useState } from 'react'
import { resolveTokenExpiryTimestamp } from '@mado/design-system/token-expiry'
import { accessTokenFormInput, initialTokenExpirySelection, isSameTokenExpirySelection } from './accessTokenForm'
import { translate } from '../i18n/translate'
import { CONNECTION_PERMISSIONS, INTERNAL_API_PERMISSIONS } from '../../api/shared/access-token-permissions'
import { accessTokenPreset, type AccessTokenPreset } from './accessTokenPresets'
import type { AccessToken, AccessTokenInput, InternalApiPermission } from '../types/accessTokens'

/** 並びによらず、同じ値の集まりか。 */
function hasSameValues(current: readonly string[], initial: readonly string[]): boolean {
  return current.length === initial.length && current.every(value => initial.includes(value))
}

export function useAccessTokenForm(input: { token: AccessToken | null; onSave: (input: AccessTokenInput) => Promise<void> }) {
  const initialName = input.token?.name ?? ''
  const initialDescription = input.token?.description ?? ''
  const initialPermissions = input.token?.permissions ?? []
  const initialConnections = input.token?.connections ?? []
  const [name, setNameValue] = useState(initialName)
  const [description, setDescriptionValue] = useState(initialDescription)
  const [permissions, setPermissions] = useState<InternalApiPermission[]>(initialPermissions)
  const [connections, setConnectionsValue] = useState<string[]>(initialConnections)
  const [initialExpiry] = useState(() => initialTokenExpirySelection(input.token))
  const [expiry, setExpiryValue] = useState(initialExpiry)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const requiresConnections = permissions.some(permission => CONNECTION_PERMISSIONS.includes(permission))
  // 閉じるときに、捨てる入力があるかを確かめるため。
  const isDirty = name !== initialName || description !== initialDescription
    || !hasSameValues(permissions, initialPermissions) || !hasSameValues(connections, initialConnections)
    || JSON.stringify(expiry) !== JSON.stringify(initialExpiry)

  // 前の入力についての誤りは、入力を変えたら消す。残すと今の入力と合わない文が出たままになる。
  function setName(value: string) { setError(null); setNameValue(value) }
  function setDescription(value: string) { setError(null); setDescriptionValue(value) }
  function setConnections(value: string[]) { setError(null); setConnectionsValue(value) }
  function setExpiry(value: typeof expiry) { setError(null); setExpiryValue(value) }
  function togglePermission(permission: InternalApiPermission) {
    setError(null)
    setPermissions(current => current.includes(permission) ? current.filter(selected => selected !== permission) : [...current, permission])
  }
  function applyPreset(preset: AccessTokenPreset) {
    setError(null)
    setPermissions(accessTokenPreset(preset))
    if (preset === 'all') setConnectionsValue(['*'])
    if (preset === 'none') setConnectionsValue([])
  }
  async function save() {
    setError(null)
    if (!name.trim()) { setError(translate('accessTokens.nameRequired')); return }
    if (!permissions.length) { setError(translate('accessTokens.choosePermission')); return }
    if (requiresConnections && connections.length === 0) { setError(translate('accessTokens.connectionsRequired')); return }
    if (permissions.includes('users:manage') && !(INTERNAL_API_PERMISSIONS.every(permission => permissions.includes(permission))
      && connections.includes('*'))) {
      setError(translate('accessTokens.usersManageHelp')); return
    }
    const keepsExpiry = input.token !== null && isSameTokenExpirySelection(expiry, initialExpiry)
    const expiresAt = keepsExpiry ? undefined : resolveTokenExpiryTimestamp(expiry)
    if (!keepsExpiry && expiresAt === undefined) {
      setError(translate(expiry.option === 'calendar' ? 'accessTokens.futureExpiry' : 'accessTokens.expiryInvalid')); return
    }
    setBusy(true)
    try {
      await input.onSave(accessTokenFormInput({ name, description, permissions, connections, expiresAt }))
    } catch (failure) { setError((failure as Error).message) }
    finally { setBusy(false) }
  }
  return { name, setName, description, setDescription, permissions, togglePermission, applyPreset,
    connections, setConnections, requiresConnections,
    expiry, setExpiry, busy, error, isDirty, save }
}
