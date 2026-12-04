import { useCallback, useEffect, useState } from 'react'
import { z } from 'zod'
import { narrowerThan } from '@mado/design-system/layout'
import { useMediaQuery } from '@mado/design-system/react'
import { RefreshCw } from 'lucide-react'
import { RowDetailsToggle } from '../components/RowDetailsToggle'
import { api } from '../lib/api/client'
import type { AuditEvent } from '../../api/shared/schemas/audit'
import { fmtDateTimeWithSeconds } from '../lib/format'
import { isFromRowControl } from '../lib/rowClick'
import { useOpenRows } from '../lib/useOpenRows'
import { localizeMessage } from '../i18n/localizeMessage'
import { useLocale } from '../i18n/useLocale'
import { translate } from '../i18n/translate'

type AuditEventRow = z.infer<typeof AuditEvent>

// 監査ログのdetailsのうち、画面が読む項目（操作の対象と、変わった値）。ほかの項目はそのまま並べる。
const AuditDetailsView = z.looseObject({
  target: z.object({ displayName: z.string().nullish() }).optional(),
  changes: z.array(z.object({ field: z.string(), label: z.string().optional(), before: z.unknown(), after: z.unknown() })).optional(),
})

function auditDetailsView(details: AuditEventRow['details']): z.infer<typeof AuditDetailsView> {
  const parsed = AuditDetailsView.safeParse(details ?? {})
  return parsed.success ? parsed.data : {}
}

const ACTION_LABELS: Record<string, string> = {
  get 'access_token.create'() { return translate('accessTokens.audit.create') },
  get 'access_token.update'() { return translate('accessTokens.audit.update') },
  get 'access_token.enable'() { return translate('accessTokens.audit.enable') },
  get 'access_token.disable'() { return translate('accessTokens.audit.disable') },
  get 'access_token.regenerate'() { return translate('accessTokens.audit.regenerate') },
  get 'access_token.delete'() { return translate('accessTokens.audit.delete') },
  get 'access_token.manage'() { return translate('accessTokens.audit.manage') },
  get 'auth.password.change'() { return translate('adminPage.changePassword') },
  get 'auth.profile.update'() { return translate('adminPage.updateAccountSettings') },
  get 'auth.bootstrap_admin'() { return translate('adminPage.createInitialAdministrator') },
  get 'auth.oidc.session_revoke'() { return translate('adminPage.revokeSsoSession') },
  get 'auth.oidc.sync'() { return translate('adminPage.syncSsoAccountInformation') },
  get 'connection.create'() { return translate('common.addConnection') },
  get 'connection.update'() { return translate('adminPage.updateConnection') },
  get 'connection.delete'() { return translate('common.deleteConnection') },
  get 'connection.default.set'() { return translate('adminPage.changeDefaultConnection') },
  // Team note をやめる前の記録。過去の行を読めるよう、名前を残す。
  get 'note.update'() { return translate('adminPage.saveSharedNote') },
  get 'note.read'() { return translate('adminPage.viewSharedNote') },
  get 'storage.readme.update'() { return translate('adminPage.saveReadme') },
  get 'storage.readme.read'() { return translate('adminPage.viewReadme') },
  get 'storage.scan.start'() { return translate('adminPage.startScan') },
  get 'storage.tag.assign'() { return translate('adminPage.assignTag') },
  get 'storage.tag.remove'() { return translate('adminPage.removeTag') },
  get 'storage.favorite.add'() { return translate('adminPage.addToFavorites') },
  get 'storage.favorite.remove'() { return translate('adminPage.removeFromFavorites') },
  get 'storage.download.raw'() { return translate('adminPage.downloadFile') },
  get 'storage.download.tar'() { return translate('adminPage.downloadArchive') },
  get 'storage.download.tar-entry'() { return translate('adminPage.downloadArchiveEntry') },
  get 'storage.preview.text'() { return translate('adminPage.viewText') },
  get 'storage.preview.image'() { return translate('adminPage.viewImage') },
  get 'tag.create'() { return translate('adminPage.createTag') },
  get 'tag.update'() { return translate('adminPage.updateTag') },
  get 'tag.delete'() { return translate('common.deleteTag') },
  get 'setting.update'() { return translate('adminPage.updateSettings') },
  get 'pricing.refresh'() { return translate('adminPage.updatePricing') },
  get 'job.cancel'() { return translate('adminPage.abortJob') },
  get 'service_account.create'() { return translate('adminPage.createServiceAccount') },
  get 'service_account.update'() { return translate('adminPage.updateServiceAccount') },
  get 'service_account.key.issue'() { return translate('adminPage.issueApiKey') },
  get 'service_account.key.revoke'() { return translate('adminPage.revokeApiKey') },
  get 'user.create'() { return translate('adminPage.createUser') },
  get 'user.update'() { return translate('adminPage.updateUser') },
  get 'user.roles.update'() { return translate('adminPage.updateUserPermissions') },
  get 'user.password.reset'() { return translate('adminPage.resetPassword') },
  get 'user.delete'() { return translate('adminPage.deleteUser') },
  get 'user.manage'() { return translate('adminPage.userOperations') },
  get 'service_account.manage'() { return translate('adminPage.serviceAccountOperations') },
}

const OUTCOME_LABELS: Record<AuditEventRow['outcome'], string> = {
  pending: 'PENDING',
  success: 'OK',
  denied: 'DENIED',
  failure: 'ERROR',
}

function formatAuditValue(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—'
  if (Array.isArray(value)) return value.length ? value.map(formatAuditValue).join(', ') : '—'
  if (typeof value === 'object') return JSON.stringify(value)
  return String(value)
}

const OUTCOME_BADGES: Record<AuditEventRow['outcome'], string> = {
  pending: 'status-attention',
  success: 'status-success',
  denied: 'status-danger',
  failure: 'status-danger',
}

function AuditTarget({ event }: { event: AuditEventRow }) {
  useLocale()
  return <>{auditDetailsView(event.details).target?.displayName ?? event.resource_id ?? event.resource_type ?? '—'}</>
}

export default function AuditPage() {
  useLocale()
  const [auditEvents, setAuditEvents] = useState<AuditEventRow[]>([])
  const [nextCursor, setNextCursor] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [openIds, toggleRow] = useOpenRows<string>()
  // 狭い画面では時刻・操作・結果だけを行に残し、操作者と対象は開いた詳細に出す。
  const isNarrow = useMediaQuery(narrowerThan('md'))

  const reload = useCallback(async () => {
    setError(null)
    try {
      const body = await api.auditEvents()
      setAuditEvents(body.events)
      setNextCursor(body.nextCursor)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : translate('adminPage.couldNotLoadAuditLogs'))
    }
  }, [])

  useEffect(() => {
    let current = true
    api.auditEvents()
      .then(body => {
        if (!current) return
        setAuditEvents(body.events)
        setNextCursor(body.nextCursor)
      })
      .catch(cause => {
        if (current) setError(cause instanceof Error ? cause.message : translate('adminPage.couldNotLoadAuditLogs'))
      })
    return () => { current = false }
  }, [])

  const loadMore = async () => {
    if (!nextCursor || loading) return
    setLoading(true)
    try {
      const body = await api.auditEvents(nextCursor)
      setAuditEvents(current => [...current, ...body.events])
      setNextCursor(body.nextCursor)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : translate('adminPage.couldNotLoadAuditLogs'))
    } finally {
      setLoading(false)
    }
  }

  const columnCount = isNarrow ? 4 : 6

  return (
    <section className="admin-audit">
      <div className="admin-toolbar admin-toolbar--end">
        <button type="button" className="button small" onClick={() => void reload()}>
          <RefreshCw size={14} aria-hidden="true" />
          {translate('common.update')}</button>
      </div>
      {error && <p className="notice error" role="alert">{localizeMessage(error)}</p>}
      {auditEvents.length === 0 ? (
        <p className="state-message">{translate('adminPage.noRecordsYet')}</p>
      ) : (
        <div className="table-scroll">
          <table className="responsive-table audit-table">
            <thead>
              <tr>
                <th scope="col">{translate('adminPage.time')}</th>
                {!isNarrow && <th scope="col">{translate('adminPage.actor')}</th>}
                <th scope="col">{translate('common.actions')}</th>
                {!isNarrow && <th scope="col">{translate('adminPage.resource')}</th>}
                <th scope="col">{translate('adminPage.outcome')}</th>
                <th scope="col" className="responsive-table-toggle"><span className="sr-only">{translate('common.showDetails')}</span></th>
              </tr>
            </thead>
            <tbody>
              {auditEvents.map(event => {
                const isOpen = openIds.has(event.id)
                const detailId = `audit-event-${event.id}`
                const changes = auditDetailsView(event.details).changes ?? []
                return [
                  <tr
                    key={event.id}
                    className={isOpen ? 'clickable-row selected' : 'clickable-row'}
                    onClick={clickEvent => { if (!isFromRowControl(clickEvent)) toggleRow(event.id) }}
                  >
                    <td>
                      <time dateTime={event.occurred_at}>{fmtDateTimeWithSeconds(event.occurred_at)}</time>
                    </td>
                    {!isNarrow && <td className="audit-label">{event.actor_label}</td>}
                    <td><span title={event.action}>{ACTION_LABELS[event.action] ?? event.action}</span></td>
                    {!isNarrow && <td className="mono break-word"><AuditTarget event={event} /></td>}
                    <td><span className={`status-badge ${OUTCOME_BADGES[event.outcome]}`}>{OUTCOME_LABELS[event.outcome]}</span></td>
                    <td className="responsive-table-toggle">
                      <RowDetailsToggle open={isOpen} controls={detailId} onToggle={() => toggleRow(event.id)} />
                    </td>
                  </tr>,
                  isOpen && (
                    <tr key={`${event.id}-details`} id={detailId} className="responsive-table-details">
                      <td colSpan={columnCount}>
                        <dl className="audit-detail">
                          {isNarrow && (
                            <>
                              <div><dt>{translate('adminPage.actor')}</dt><dd>{event.actor_label}</dd></div>
                              <div><dt>{translate('adminPage.resource')}</dt><dd className="mono"><AuditTarget event={event} /></dd></div>
                            </>
                          )}
                          {changes.map((change, index) => (
                            <div key={`${change.field}-${index}`}>
                              <dt>{change.label ?? change.field}</dt>
                              <dd className="audit-change">
                                <del>{formatAuditValue(change.before)}</del>
                                <span aria-hidden="true">→</span>
                                <ins>{formatAuditValue(change.after)}</ins>
                              </dd>
                            </div>
                          ))}
                          {changes.length === 0 && Object.entries(event.details ?? {})
                            .filter(([key]) => key !== 'target')
                            .map(([key, value]) => (
                              <div key={key}><dt>{key}</dt><dd className="mono">{formatAuditValue(value)}</dd></div>
                            ))}
                        </dl>
                        {(!event.details || Object.keys(event.details).length === 0) && (
                          <p className="muted audit-detail__empty">{translate('adminPage.noDetails')}</p>
                        )}
                      </td>
                    </tr>
                  ),
                ]
              })}
            </tbody>
          </table>
        </div>
      )}
      {nextCursor && (
        <div className="admin-more">
          <button type="button" className="button small" disabled={loading} onClick={() => void loadMore()}>
            {loading ? translate('common.loading') : translate('adminPage.showMore')}
          </button>
        </div>
      )}
    </section>
  )
}
