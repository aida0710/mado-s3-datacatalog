import { useState, type FormEvent } from 'react'
import { AUDIT_CATEGORIES, type AuditCategory } from '../../api/shared/audit-categories'
import { EMPTY_AUDIT_FILTERS, hasAuditFilters, type AuditFilterInput } from '../lib/auditFilters'
import { AUDIT_CATEGORY_LABELS } from '../i18n/auditLabels'
import { useLocale } from '../i18n/useLocale'
import { translate } from '../i18n/translate'

/**
 * 監査ログの絞り込み。打つたびに読み直さないよう、「絞り込む」で確定した条件だけを渡す。
 * 期間は終了日を開始日より前にできない（ブラウザの min で止める）。
 */
export function AuditFilterForm({ applied, onApply }: { applied: AuditFilterInput; onApply: (filters: AuditFilterInput) => void }) {
  useLocale()
  const [draft, setDraft] = useState(applied)
  const update = (patch: Partial<AuditFilterInput>) => setDraft(current => ({ ...current, ...patch }))

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    onApply(draft)
  }
  const clear = () => {
    setDraft(EMPTY_AUDIT_FILTERS)
    onApply(EMPTY_AUDIT_FILTERS)
  }

  return (
    <form className="audit-filters" role="search" aria-label={translate('adminPage.auditFilters')} onSubmit={submit}>
      <label className="field">
        <span>{translate('adminPage.actor')}</span>
        <input type="search" value={draft.actor} placeholder={translate('adminPage.auditActorPlaceholder')} onChange={event => update({ actor: event.target.value })} />
      </label>
      <label className="field">
        <span>{translate('adminPage.auditActionType')}</span>
        <select value={draft.category} onChange={event => update({ category: event.target.value as AuditCategory | '' })}>
          <option value="">{translate('adminPage.allActions')}</option>
          {AUDIT_CATEGORIES.map(category => <option key={category} value={category}>{AUDIT_CATEGORY_LABELS[category]}</option>)}
        </select>
      </label>
      <label className="field">
        <span>{translate('adminPage.resource')}</span>
        <input type="search" value={draft.target} placeholder={translate('adminPage.auditTargetPlaceholder')} onChange={event => update({ target: event.target.value })} />
      </label>
      <label className="field">
        <span>{translate('adminPage.auditFromDate')}</span>
        <input type="date" value={draft.fromDate} max={draft.toDate || undefined} onChange={event => update({ fromDate: event.target.value })} />
      </label>
      <label className="field">
        <span>{translate('adminPage.auditToDate')}</span>
        <input type="date" value={draft.toDate} min={draft.fromDate || undefined} onChange={event => update({ toDate: event.target.value })} />
      </label>
      <div className="audit-filters__actions">
        <button type="submit" className="button small primary">{translate('adminPage.applyFilters')}</button>
        {(hasAuditFilters(draft) || hasAuditFilters(applied)) && (
          <button type="button" className="button small" onClick={clear}>{translate('adminPage.clearFilters')}</button>
        )}
      </div>
    </form>
  )
}
