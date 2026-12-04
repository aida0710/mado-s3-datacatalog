import { useState } from 'react'
import { useQuery } from '@mado/design-system/react'
import { accessTokensApi } from './api/accessTokens'
import { translate } from '../i18n/translate'
import type { AccessToken, AccessTokenDialog, AccessTokenInput, AccessTokenSecret } from '../types/accessTokens'

/** 一覧の上に出す、操作の結果の知らせ。無効にしたときは、無効にした後のトークンを持って元に戻せるようにする。 */
export interface AccessTokenNotice {
  message: string
  reenable?: AccessToken
}

export function useAccessTokens() {
  const tokens = useQuery({ key: 'access-tokens', load: () => accessTokensApi.list() })
  const reload = tokens.reload
  const [dialog, setDialog] = useState<AccessTokenDialog | null>(null)
  const [secret, setSecret] = useState<AccessTokenSecret | null>(null)
  const [notice, setNotice] = useState<AccessTokenNotice | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pendingId, setPendingId] = useState<string | null>(null)

  function showSecret(issued: { accessToken: AccessToken; token: string }) {
    setNotice(null)
    setSecret({ label: issued.accessToken.name, value: issued.token })
  }
  async function save(input: AccessTokenInput) {
    if (dialog?.type === 'edit') await accessTokensApi.update(dialog.token, input)
    else showSecret(await accessTokensApi.create(input))
    setDialog(null)
    reload()
  }
  async function regenerate(token: AccessToken) {
    showSecret(await accessTokensApi.regenerate(token))
    setDialog(null)
    reload()
  }
  async function deleteToken(token: AccessToken) {
    await accessTokensApi.delete(token)
    setSecret(null)
    setDialog(null)
    setNotice({ message: translate('adminPage.deleted', { value0: token.name }) })
    reload()
  }
  async function changeStatus(token: AccessToken, status: 'active' | 'disabled') {
    setPendingId(token.id)
    setError(null)
    setNotice(null)
    try {
      const { accessToken } = await accessTokensApi.update(token, { status })
      setNotice(status === 'disabled'
        ? { message: translate('accessTokens.disabledNotice', { value0: token.name }), reenable: accessToken }
        : { message: translate('accessTokens.enabledNotice', { value0: token.name }) })
      reload()
    } catch (failure) { setError((failure as Error).message) }
    finally { setPendingId(null) }
  }
  return { tokens, reload, dialog, setDialog, secret, clearSecret: () => setSecret(null),
    notice, error, pendingId, save, regenerate, deleteToken,
    toggleStatus: (token: AccessToken) => changeStatus(token, token.status === 'disabled' ? 'active' : 'disabled'),
    reenable: (token: AccessToken) => changeStatus(token, 'active') }
}
