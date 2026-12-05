import { useMemo, useState } from 'react'
import { z } from 'zod'
import { narrowerThan } from '@mado/design-system/layout'
import { useMediaQuery } from '@mado/design-system/react'
import { RefreshCw } from 'lucide-react'
import { AuditFilterForm } from '../components/AuditFilterForm'
import { RowDetailsToggle } from '../components/RowDetailsToggle'
import { EMPTY_AUDIT_FILTERS, hasAuditFilters, toAuditQuery } from '../lib/auditFilters'
import { fmtDateTime, fmtDateTimeWithSeconds } from '../lib/format'
import { isFromRowControl } from '../lib/rowClick'
import { useAuditEvents, type AuditEventRow } from '../lib/useAuditEvents'
import { useConnectionNames } from '../lib/useConnectionNames'
import { useOpenRows } from '../lib/useOpenRows'
import { ACTION_LABELS, formatAuditChangeValue, otherAuditDetails } from '../i18n/auditLabels'
import { localizeMessage } from '../i18n/localizeMessage'
import { useLocale } from '../i18n/useLocale'
import { translate } from '../i18n/translate'

// 監査ログのdetailsのうち、画面が読む項目（操作の対象と、変わった値）。ほかの項目はそのまま並べる。
const AuditDetailsView = z.looseObject({
  target: z.object({ displayName: z.string().nullish() }).optional(),
  changes: z.array(z.object({ field: z.string(), label: z.string().optional(), before: z.unknown(), after: z.unknown() })).optional(),
})

function auditDetailsView(details: AuditEventRow['details']): z.infer<typeof AuditDetailsView> {
  const parsed = AuditDetailsView.safeParse(details ?? {})
  return parsed.success ? parsed.data : {}
}

/** 変わった値に許可する接続があるか。接続の名前の表は、その詳細を開いたときにだけ読む。 */
function changesConnections(event: AuditEventRow): boolean {
  return auditDetailsView(event.details).changes?.some(change => change.field === 'connections') ?? false
}

/** 対象の名前。名前を残していない古い記録は ID を出す。 */
function auditTargetLabel(event: AuditEventRow): string {
  return auditDetailsView(event.details).target?.displayName ?? event.resource_id ?? '—'
}

function AuditEventDetails({ event, isNarrow, connectionNames }: {
  event: AuditEventRow
  isNarrow: boolean
  connectionNames: ReadonlyMap<string, string> | null
}) {
  const changes = auditDetailsView(event.details).changes ?? []
  const context = { resourceType: event.resource_type, connectionNames }
  const otherDetails = changes.length === 0 ? otherAuditDetails({ ...context, details: event.details }) : []
  return (
    <>
      <dl className="audit-detail">
        {isNarrow && (
          <>
            <div><dt>{translate('columnHeader.actor')}</dt><dd>{event.actor_label}</dd></div>
            <div><dt>{translate('columnHeader.resource')}</dt><dd>{auditTargetLabel(event)}</dd></div>
          </>
        )}
        {changes.map((change, index) => (
          <div key={`${change.field}-${index}`}>
            <dt>{change.label ?? change.field}</dt>
            <dd className="audit-change">
              <del>{formatAuditChangeValue({ ...context, field: change.field, value: change.before })}</del>
              <span aria-hidden="true">→</span>
              <ins>{formatAuditChangeValue({ ...context, field: change.field, value: change.after })}</ins>
            </dd>
          </div>
        ))}
        {otherDetails.map(([key, value]) => (
          <div key={key}><dt>{key}</dt><dd>{value}</dd></div>
        ))}
      </dl>
      {changes.length === 0 && otherDetails.length === 0 && (
        <p className="muted audit-detail__empty">{translate('adminPage.noDetails')}</p>
      )}
    </>
  )
}

export default function AuditPage() {
  useLocale()
  const [filters, setFilters] = useState(EMPTY_AUDIT_FILTERS)
  const query = useMemo(() => toAuditQuery(filters), [filters])
  const { events, nextCursor, loading, loadingMore, error, reload, loadMore } = useAuditEvents(query)
  const [openIds, toggleRow] = useOpenRows<string>()
  const connectionNames = useConnectionNames(events.some(event => openIds.has(event.id) && changesConnections(event)))
  // 狭い画面では時刻と操作だけを列にし、対象の名前は操作の下に出す。操作者は開いた詳細に出す。
  const isNarrow = useMediaQuery(narrowerThan('md'))
  const columnCount = isNarrow ? 3 : 5

  return (
    <section className="admin-audit">
      <AuditFilterForm applied={filters} onApply={setFilters} />
      <div className="admin-toolbar audit-toolbar">
        <p className="muted audit-toolbar__note">{translate('adminPage.auditShowsSuccessfulChangesOnly')}</p>
        <button type="button" className="button small" onClick={reload}>
          <RefreshCw size={14} aria-hidden="true" />
          {translate('common.update')}</button>
      </div>
      {error && <p className="notice error" role="alert">{localizeMessage(error)}</p>}
      {events.length === 0 ? (
        <p className="state-message" role="status">
          {loading ? translate('common.loading')
            : hasAuditFilters(filters) ? translate('adminPage.noMatchingAuditRecords') : translate('adminPage.noRecordsYet')}
        </p>
      ) : (
        <div className="table-scroll">
          <table className="responsive-table audit-table" aria-busy={loading}>
            <thead>
              <tr>
                <th scope="col">{translate('adminPage.time')}</th>
                {!isNarrow && <th scope="col">{translate('columnHeader.actor')}</th>}
                <th scope="col">{translate('columnHeader.action')}</th>
                {!isNarrow && <th scope="col">{translate('columnHeader.resource')}</th>}
                <th scope="col" className="responsive-table-toggle"><span className="sr-only">{translate('common.showDetails')}</span></th>
              </tr>
            </thead>
            <tbody>
              {events.map(event => {
                const isOpen = openIds.has(event.id)
                const detailId = `audit-event-${event.id}`
                const actionLabel = ACTION_LABELS[event.action] ?? event.action
                return [
                  <tr
                    key={event.id}
                    className={isOpen ? 'clickable-row selected' : 'clickable-row'}
                    onClick={clickEvent => { if (!isFromRowControl(clickEvent)) toggleRow(event.id) }}
                  >
                    <td className={isNarrow ? undefined : 'audit-time'}>
                      {/* ほかの画面と同じ分までの形で出す。同じ分に並ぶ記録の前後は、秒まで title で見られる。 */}
                      <time dateTime={event.occurred_at} title={fmtDateTimeWithSeconds(event.occurred_at)}>{fmtDateTime(event.occurred_at)}</time>
                    </td>
                    {!isNarrow && <td className="audit-label">{event.actor_label}</td>}
                    <td>
                      {isNarrow ? (
                        <span className="audit-action">
                          <span title={event.action}>{actionLabel}</span>
                          <small className="audit-action__target">{auditTargetLabel(event)}</small>
                        </span>
                      ) : <span title={event.action}>{actionLabel}</span>}
                    </td>
                    {!isNarrow && <td className="break-word">{auditTargetLabel(event)}</td>}
                    <td className="responsive-table-toggle">
                      <RowDetailsToggle open={isOpen} controls={detailId} onToggle={() => toggleRow(event.id)} />
                    </td>
                  </tr>,
                  isOpen && (
                    <tr key={`${event.id}-details`} id={detailId} className="responsive-table-details">
                      <td colSpan={columnCount}><AuditEventDetails event={event} isNarrow={isNarrow} connectionNames={connectionNames} /></td>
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
          <button type="button" className="button small" disabled={loadingMore} onClick={() => void loadMore()}>
            {loadingMore ? translate('common.loading') : translate('adminPage.showMore')}
          </button>
        </div>
      )}
    </section>
  )
}
