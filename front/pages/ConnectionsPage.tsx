import { useCallback, useEffect, useReducer, useState, type ReactNode } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { ChevronDown, ChevronUp, Plus } from 'lucide-react'
import { narrowerThan } from '@mado/design-system/layout'
import { useMediaQuery } from '@mado/design-system/react'
import { api } from '../lib/api/client'
import type { Connection } from '../lib/api/types'
import { ActionMenu, type MenuItem } from '../components/ActionMenu'
import { ConnectionDeleteConfirm } from '../components/ConnectionDeleteConfirm'
import { DismissibleNotice } from '../components/DismissibleNotice'
import { ImportExportButtons } from '../components/ImportExportButtons'
import { ImportResultNotice } from '../components/ImportResultNotice'
import { ViewOnlyNote } from '../components/PermissionNotice'
import { SettingsSectionHeader } from '../components/SettingsSectionHeader'
import { readConnectionSavedNotice } from '../lib/connectionSavedNotice'
import { buildConnectionsExport, readConnectionsExportEntries } from '../lib/connectionsExportFile'
import { planConnectionsImport, previewConnectionsImport, runConnectionsImport } from '../lib/connectionsImport'
import { downloadJson, type ImportMode, type ImportResult } from '../lib/jsonFile'
import { invalidateCapabilitiesCache } from '../lib/useCapabilities'
import { useHasPermission } from '../lib/useHasPermission'
import { TranslatedMessage } from '../i18n/TranslatedMessage'
import { localizeMessage } from '../i18n/localizeMessage'
import { useLocale } from '../i18n/useLocale'
import { translate } from '../i18n/translate'
import { CAPABILITY_UI } from '../i18n/connectionOptions'


/** 一覧の表の列。primary の列は狭い画面でも行に残し、ほかは行の下に開く詳細へ移す。 */
interface Column {
  key: string
  header: string
  primary: boolean
  className?: string
  render: (connection: Connection) => ReactNode
}

interface State {
  connections: Connection[]
  loading: boolean
  error: string | null
  deleting: Connection | null
}

type Action =
  | { type: 'startLoad' }
  | { type: 'loadOk'; rows: Connection[] }
  | { type: 'loadErr'; error: string }
  | { type: 'openDelete'; connection: Connection }
  | { type: 'closeDelete' }

const initial: State = {
  connections: [],
  loading: true,
  error: null,
  deleting: null,
}

function reducer(s: State, a: Action): State {
  switch (a.type) {
    case 'startLoad':
      return { ...s, loading: true, error: null }
    case 'loadOk':
      return { ...s, loading: false, connections: a.rows }
    case 'loadErr':
      return { ...s, loading: false, error: a.error }
    case 'openDelete':
      return { ...s, deleting: a.connection }
    case 'closeDelete':
      return { ...s, deleting: null }
  }
}

// 行の「⋯」のメニューの幅の下限。項目は「デフォルトを外す」「削除」の短い名前だけなので、
// コピーの値を読ませるための既定の幅 (280px) では右に大きな空きが出る。
const ROW_MENU_MIN_WIDTH = 160

/** 表の行の id。保存した接続の行へ送るのに使う。 */
const connectionRowId = (connectionId: string) => `connection-row-${connectionId}`

export default function ConnectionsPage() {
  useLocale()
  const [state, dispatch] = useReducer(reducer, initial)
  const { connections, loading, error, deleting } = state
  const isNarrow = useMediaQuery(narrowerThan('md'))
  // 接続の追加・編集・デフォルトの切り替え・取り込みは connections:manage、削除は connections:delete (API の検査と同じ)。
  // 書き出しも管理する人だけに出す。管理できない人の一覧には許可したユーザーが入らないので、書き出しが欠けるため。
  const canManage = useHasPermission('connections:manage')
  const canDelete = useHasPermission('connections:delete')
  const location = useLocation()
  const navigate = useNavigate()
  // 編集の画面で保存して戻ってきたら、画面の移動に載ってきた知らせを出す。
  const [savedNotice] = useState(() => readConnectionSavedNotice(location.state))
  // 一覧の上に出す、済んだ操作の知らせ (保存・削除・書き出し)。
  const [notice, setNotice] = useState<string | null>(() => savedNotice && translate(
    savedNotice.kind === 'created' ? 'connectionsPage.connectionAdded' : 'connectionsPage.connectionSaved',
    { value0: savedNotice.name },
  ))
  const [importResult, setImportResult] = useState<ImportResult | null>(null)
  // 保存して戻ってきた接続。行を目立たせ、その行まで送る。
  const savedConnectionId = savedNotice?.connectionId ?? null
  const [openIds, setOpenIds] = useState<ReadonlySet<string>>(() => new Set())
  const toggleRow = (id: string) => setOpenIds(current => {
    const next = new Set(current)
    if (!next.delete(id)) next.add(id)
    return next
  })

  const refresh = useCallback(() => {
    dispatch({ type: 'startLoad' })
    // 権限を読むために接続一覧をセッション内でメモしているので、
    // 接続を触ったらそちらも捨てる (ピン留めカードが古い権限で描かれないように)。
    invalidateCapabilitiesCache()
    api.listConnections()
      .then(rows => dispatch({ type: 'loadOk', rows }))
      .catch((e: Error) => dispatch({ type: 'loadErr', error: e.message }))
  }, [])
  useEffect(() => { refresh() }, [refresh])

  // 保存の知らせは読んだら履歴から外し、再読み込みでもう一度出ないようにする。
  useEffect(() => {
    if (location.state) navigate(location.pathname, { replace: true, state: null })
  }, [location.pathname, location.state, navigate])

  useEffect(() => {
    if (savedConnectionId === null) return
    document.getElementById(connectionRowId(savedConnectionId))?.scrollIntoView?.({ block: 'center' })
  }, [savedConnectionId, connections])

  const handleDelete = (connection: Connection) => async () => {
    await api.deleteConnection(connection.id)
    dispatch({ type: 'closeDelete' })
    setNotice(translate('connectionsPage.connectionDeleted', { value0: connection.name }))
    refresh()
  }
  const changeDefault = async (change: () => Promise<unknown>) => {
    try {
      await change()
      refresh()
    } catch (e) {
      dispatch({ type: 'loadErr', error: (e as Error).message })
    }
  }

  const handleExport = () => {
    downloadJson('mado-connections.json', buildConnectionsExport(connections))
    setNotice(translate('connectionsPage.exportedWithoutKeys', { value0: connections.length }))
  }

  const handleImport = (data: unknown, mode: ImportMode) =>
    runConnectionsImport(planConnectionsImport({ entries: readConnectionsExportEntries(data), existing: connections, mode }))

  const restrictions = (connection: Connection) =>
    CAPABILITY_UI.filter(({ key }) => !connection.capabilities[key]).map(({ label }) => label)

  /** 行の「⋯」に並べる操作。管理できる人にはデフォルトの切り替え、消せる人には削除。 */
  const rowMenuItems = (connection: Connection): MenuItem[] => {
    const items: MenuItem[] = []
    if (canManage) {
      items.push(connection.isDefault
        ? {
            kind: 'action', label: translate('connectionsPage.unsetDefault'),
            onSelect: () => void changeDefault(() => api.updateConnection(connection.id, { isDefault: false })),
          }
        : {
            kind: 'action', label: translate('connectionsPage.setAsDefault'),
            onSelect: () => void changeDefault(() => api.setDefaultConnection(connection.id)),
          })
    }
    if (canDelete) {
      items.push({
        kind: 'action', label: translate('common.delete'), danger: true,
        onSelect: () => dispatch({ type: 'openDelete', connection }),
      })
    }
    return items
  }

  const columns: Column[] = [
    {
      key: 'name',
      header: translate('columnHeader.name'),
      primary: true,
      render: connection => (
        <>
          <span className="connection-name">
            <strong>{connection.name}</strong>
            {connection.isDefault && (
              <span className="status-badge status-accent">{translate('connectionsPage.default')}</span>
            )}
            {/* 許可したユーザーは管理する人にだけ返るので、ほかの人には人数を出さない (0人と読めてしまう)。 */}
            {connection.visibility.mode === 'whitelist' && (canManage ? (
              <span
                className="status-badge status-neutral"
                title={translate('connectionsPage.usersAllowed', { value0: connection.visibility.allowedUsers.length })}
              >
                {translate('connectionsPage.allowlistCount', { value0: connection.visibility.allowedUsers.length })}
              </span>
            ) : (
              <span className="status-badge status-neutral">{translate('connectionsPage.allowlist')}</span>
            ))}
          </span>
          {/* 制限がかかっている接続は一覧から分かるようにする
              (編集画面を開かないと分からないと、事故の原因になる)。 */}
          {restrictions(connection).length > 0 && (
            <span className="connection-restrictions muted">
              {translate('connectionsPage.restrictions')}{' '}{restrictions(connection).join(' / ')}
            </span>
          )}
        </>
      ),
    },
    {
      key: 'endpoint',
      header: translate('connectionsPage.endpointRegion'),
      primary: false,
      className: 'mono',
      render: connection => (
        <>
          {/* endpoint は空白を含まない長い 1 トークン (R2 の
              https://<32桁hash>.r2.cloudflarestorage.com 等) になりうるので、語中で折り返す。 */}
          <span className="connection-endpoint break-word">{connection.endpoint}</span>
          <span className="connection-region muted">{connection.region}</span>
        </>
      ),
    },
    {
      key: 'other',
      header: canManage ? translate('connectionsPage.accessKeyAndCompatibility') : translate('connectionsPage.compatibility'),
      primary: false,
      className: 'mono muted',
      // 項目の途中 (list-v2 のハイフンなど) では折り返さず、項目の間で折り返す。
      // アクセスキーの伏せ字は、API が鍵を扱う人 (管理する人) にだけ返す。
      render: connection => [
        connection.accessKeyIdMasked !== null
          ? translate('connectionsPage.maskedAccessKey', { value0: connection.accessKeyIdMasked })
          : null,
        connection.forcePathStyle ? 'path-style' : null,
        `list-${connection.listObjectsVersion}`,
      ].filter(item => item !== null).map((item, index) => (
        <span key={item}>
          {index > 0 && ' · '}
          <span className="nowrap">{item}</span>
        </span>
      )),
    },
    {
      key: 'actions',
      header: translate('common.actions'),
      primary: false,
      className: 'row-actions',
      render: connection => (
        <span className="row-actions__buttons">
          <Link className="button small" to={`/storage/${encodeURIComponent(connection.id)}/`}>{translate('common.open')}</Link>
          {canManage && (
            <Link className="button small" to={`/settings/connections/${encodeURIComponent(connection.id)}`}>{translate('common.edit')}</Link>
          )}
          {/* デフォルトの切り替えと削除はたまにしか使わないので「⋯」の奥に置き、隣の行の削除の押し間違いを防ぐ。 */}
          {(canManage || canDelete) && (
            <ActionMenu
              items={rowMenuItems(connection)}
              ariaLabel={translate('actionMenu.actionsFor', { value0: connection.name })}
              minWidth={ROW_MENU_MIN_WIDTH}
            />
          )}
        </span>
      ),
    },
  ]
  // 狭い画面では名前だけを行に残し、ほかは行の下に開く (共通の部品の .responsive-table)。
  const rowColumns = isNarrow ? columns.filter(column => column.primary) : columns
  const detailColumns = isNarrow ? columns.filter(column => !column.primary) : []

  return (
    <section>
      <SettingsSectionHeader
        title={canManage ? translate('connectionsPage.manageObjectStorageConnections') : translate('connectionsPage.objectStorageConnections')}
        actions={canManage && (
          <>
            <ImportExportButtons
              what={translate('connectionsPage.importTarget')}
              replaceWarning={translate('connectionDeleteConfirm.relatedDataIsDeleted')}
              onExport={handleExport}
              onImport={handleImport}
              inspectFile={data => previewConnectionsImport(readConnectionsExportEntries(data), connections)}
              onResult={setImportResult}
              onDone={refresh}
            />
            <Link className="button primary small" to="/settings/connections/new">
              <Plus size={14} aria-hidden="true" />
              {translate('common.add')}</Link>
          </>
        )}
      />

      {!canManage && <ViewOnlyNote permission="connections:manage" />}
      <p className="muted connections-default-note">{translate('connectionsPage.defaultConnectionNote')}</p>
      {notice && (
        <DismissibleNotice tone="success" onDismiss={() => setNotice(null)}>{notice}</DismissibleNotice>
      )}
      {importResult && <ImportResultNotice result={importResult} onDismiss={() => setImportResult(null)} />}
      {loading && <p className="state-message">{translate('common.loading')}</p>}
      {error && <p className="notice error">{localizeMessage(error)}</p>}

      {!loading && connections.length === 0 && (
        <div className="empty-state">
          <h3>{translate('connectionsPage.noConnectionsYet')}</h3>
          {canManage && (
            <>
              <p>
                <TranslatedMessage message="connectionsPage.connectionsAvailableAt" values={{ value0: <code>/storage/&lt;id&gt;/</code> }} /><br />
                {translate('connectionsPage.registerTheEndpointRegionAndAccessKeyTogether')}</p>
              <Link className="button primary" to="/settings/connections/new">
                <Plus size={15} aria-hidden="true" />
                {translate('connectionsPage.addYourFirstConnection')}</Link>
            </>
          )}
        </div>
      )}

      {connections.length > 0 && (
        <div className="table-scroll">
          <table className="responsive-table connections-table">
            <thead>
              <tr>
                {rowColumns.map(column => (
                  <th key={column.key} scope="col">
                    {column.key === 'actions' ? <span className="sr-only">{column.header}</span> : column.header}
                  </th>
                ))}
                {isNarrow && (
                  <th scope="col" className="responsive-table-toggle">
                    <span className="sr-only">{translate('common.showDetails')}</span>
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {connections.map(connection => {
                const isOpen = isNarrow && openIds.has(connection.id)
                const detailId = `connection-details-${connection.id}`
                return [
                  <tr
                    key={connection.id}
                    id={connectionRowId(connection.id)}
                    className={connection.id === savedConnectionId ? 'connection-row--saved' : undefined}
                  >
                    {rowColumns.map(column => (
                      <td key={column.key} className={column.className}>{column.render(connection)}</td>
                    ))}
                    {isNarrow && (
                      <td className="responsive-table-toggle">
                        <button
                          type="button"
                          className="icon-button"
                          aria-expanded={isOpen}
                          aria-controls={detailId}
                          aria-label={isOpen ? translate('common.hideDetails') : translate('common.showDetails')}
                          title={isOpen ? translate('common.hideDetails') : translate('common.showDetails')}
                          onClick={() => toggleRow(connection.id)}
                        >
                          {isOpen ? <ChevronUp size={18} aria-hidden="true" /> : <ChevronDown size={18} aria-hidden="true" />}
                        </button>
                      </td>
                    )}
                  </tr>,
                  isOpen && (
                    <tr key={`${connection.id}-details`} id={detailId} className="responsive-table-details">
                      <td colSpan={rowColumns.length + 1}>
                        <dl>
                          {detailColumns.map(column => (
                            <div key={column.key}>
                              {/* 操作のボタンは見出しを付けずに一行を使って並べる (名前は読み上げにだけ残す)。 */}
                              <dt className={column.key === 'actions' ? 'sr-only' : undefined}>{column.header}</dt>
                              <dd className={column.className}>{column.render(connection)}</dd>
                            </div>
                          ))}
                        </dl>
                      </td>
                    </tr>
                  ),
                ]
              })}
            </tbody>
          </table>
        </div>
      )}

      {deleting && (
        <ConnectionDeleteConfirm
          connection={deleting}
          onConfirm={handleDelete(deleting)}
          onCancel={() => dispatch({ type: 'closeDelete' })}
        />
      )}
    </section>
  )
}
