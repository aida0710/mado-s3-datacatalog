import { useEffect, useReducer, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ConnectionForm } from '../components/ConnectionForm'
import { PermissionRequiredNotice } from '../components/PermissionNotice'
import { api } from '../lib/api/client'
import type { Connection } from '../lib/api/types'
import type { ConnectionSavedNotice } from '../lib/connectionSavedNotice'
import { invalidateCapabilitiesCache } from '../lib/useCapabilities'
import { useUnsavedChangesGuard } from '../lib/useUnsavedChangesGuard'
import { useHasPermission } from '../lib/useHasPermission'
import { localizeMessage } from '../i18n/localizeMessage'
import { useLocale } from '../i18n/useLocale'
import { translate } from '../i18n/translate'

interface State {
  loading: boolean
  connection: Connection | null
  error: string | null
}

type Action =
  | { type: 'loaded'; connection: Connection }
  | { type: 'failed'; error: string }

function reducer(state: State, action: Action): State {
  if (action.type === 'loaded') return { loading: false, connection: action.connection, error: null }
  return { ...state, loading: false, error: action.error }
}

export default function ConnectionEditorPage() {
  useLocale()
  const { connectionId } = useParams<{ connectionId: string }>()
  const navigate = useNavigate()
  const creating = connectionId === undefined
  // 作成も更新も connections:manage (API の検査と同じ)。無ければフォームを出さない。
  const canManage = useHasPermission('connections:manage')
  const [state, dispatch] = useReducer(reducer, {
    loading: !creating,
    connection: null,
    error: null,
  })

  useEffect(() => {
    if (creating || !canManage) return
    let current = true
    api.listConnections()
      .then(connections => {
        if (!current) return
        const connection = connections.find(row => row.id === connectionId)
        if (!connection) throw new Error(translate('connectionEditorPage.connectionNotFound'))
        dispatch({ type: 'loaded', connection })
      })
      .catch((cause: Error) => {
        if (current) dispatch({ type: 'failed', error: cause.message })
      })
    return () => { current = false }
  }, [connectionId, creating, canManage])

  const [dirty, setDirty] = useState(false)
  const { allowNextNavigation } = useUnsavedChangesGuard(dirty, translate('connectionEditorPage.discardUnsavedChanges'))

  // 保存したら確かめずに一覧へ戻り、どの接続を保存したかを知らせる。
  const done = (saved: Connection, kind: ConnectionSavedNotice['kind']) => {
    invalidateCapabilitiesCache()
    allowNextNavigation()
    const notice: ConnectionSavedNotice = { kind, connectionId: saved.id, name: saved.name }
    navigate('/settings/connections', { state: notice })
  }

  // 一覧では編集の導線を出していないが、URL を直に開かれた場合の受け皿。
  if (!canManage) return (
    <div>
      <PermissionRequiredNotice permission="connections:manage" />
      <Link className="button" to="/settings/connections">{translate('connectionEditorPage.backToConnections')}</Link>
    </div>
  )
  if (state.loading) return <p className="state-message">{translate('common.loading')}</p>
  if (state.error) return (
    <div>
      <p className="notice error" role="alert">{localizeMessage(state.error)}</p>
      <Link className="button" to="/settings/connections">{translate('connectionEditorPage.backToConnections')}</Link>
    </div>
  )

  const mode = creating
    ? {
        kind: 'create' as const,
        onSubmit: async (input: Parameters<typeof api.createConnection>[0]) => {
          done(await api.createConnection(input), 'created')
        },
      }
    : {
        kind: 'edit' as const,
        current: state.connection!,
        onSubmit: async (input: Parameters<typeof api.updateConnection>[1]) => {
          done(await api.updateConnection(connectionId!, input), 'updated')
        },
      }

  return (
    <ConnectionForm
      mode={mode}
      presentation="page"
      onClose={() => navigate('/settings/connections')}
      onDirtyChange={setDirty}
    />
  )
}
