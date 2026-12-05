import { lazy, Suspense, useEffect, useReducer } from 'react'
import { Route, Routes, Link, useSearchParams } from 'react-router-dom'
import { api } from '../lib/api/client'
import type { Connection } from '../lib/api/types'
import { ConnectionContext } from '../lib/connectionContext'
import StorageIndex from './StorageIndex'
import StorageBucket from './StorageBucket'
import { useLocale } from '../i18n/useLocale'
import { localizeMessage } from '../i18n/localizeMessage'
import { translate } from '../i18n/translate'

// README 編集ページは Monaco エディタを抱えるので別チャンクに切り出す。
// 編集ボタンを押さないユーザに ~1MB のロードを発生させないため。
const ReadmeEditPage = lazy(() => import('./ReadmeEditPage'))
const CapacityMetricsPage = lazy(() => import('./CapacityMetricsPage'))

function StorageIndexRoute({ connectionId }: Props) {
  useLocale()
  const [params] = useSearchParams()
  return params.get('view') === 'capacity'
    ? <CapacityMetricsPage connectionId={connectionId} />
    : <StorageIndex connectionId={connectionId} />
}

interface Props { connectionId: string }

interface State {
  connection: Connection | null
  error: string | null
  loading: boolean
}

type Action =
  | { type: 'startLoad' }
  | { type: 'loadOk'; connection: Connection | null }
  | { type: 'loadErr'; error: string }
  | { type: 'notFound'; connectionId: string }

const initial: State = { connection: null, error: null, loading: true }

function reducer(s: State, a: Action): State {
  switch (a.type) {
    case 'startLoad':
      return { ...s, loading: true, error: null }
    case 'loadOk':
      return { connection: a.connection, error: null, loading: false }
    case 'loadErr':
      return { ...s, error: a.error, loading: false }
    // 見る権限の無い接続も一覧に出ないので、無い接続と区別できない。どちらもあり得ると書く。
    case 'notFound':
      return { connection: null, error: translate('storagePage.connectionNotFoundOrNoAccess', { value0: a.connectionId }), loading: false }
  }
}

export default function StoragePage({ connectionId }: Props) {
  useLocale()
  const [state, dispatch] = useReducer(reducer, initial)
  const { connection, error, loading } = state

  useEffect(() => {
    dispatch({ type: 'startLoad' })
    api.listConnections()
      .then(list => {
        const found = list.find(c => c.id === connectionId) ?? null
        if (found) dispatch({ type: 'loadOk', connection: found })
        else dispatch({ type: 'notFound', connectionId })
      })
      .catch(e => dispatch({ type: 'loadErr', error: (e as Error).message }))
  }, [connectionId])

  if (loading) {
    return <p className="state-message">{translate('common.loading')}</p>
  }
  if (error || !connection) {
    return (
      <>
        <header className="page-header">
          <div><h1>{translate('section.storage')}</h1></div>
        </header>
        <div className="empty-state">
          <h2>{error ? localizeMessage(error) : translate('common.unknown')}</h2>
          {/* /storage は既定の接続のバケット一覧を開く。接続の一覧ではないので、そう読める名前にする。 */}
          <Link className="button primary" to="/storage">{translate('storagePage.goToStorageTop')}</Link>
        </div>
      </>
    )
  }
  return (
    <ConnectionContext.Provider value={connection}>
      <Suspense fallback={<p className="state-message">{translate('common.loading')}</p>}>
        <Routes>
          <Route path="/"                       element={<StorageIndexRoute connectionId={connectionId} />} />
          {/* edit-readme は固定セグメントから始まるので :bucket/* より specificity が高く、
              :bucket = 'edit-readme' という偶発的衝突は発生しない。               */}
          <Route path="edit-readme/:bucket/*"   element={<ReadmeEditPage connectionId={connectionId} />} />
          <Route path=":bucket/*"               element={<StorageBucket  connectionId={connectionId} />} />
        </Routes>
      </Suspense>
    </ConnectionContext.Provider>
  )
}
