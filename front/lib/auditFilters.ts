import type { AuditCategory } from '../../api/shared/audit-categories'

/** 監査ログの絞り込みの入力。日付は input type="date" の値（YYYY-MM-DD）。空なら絞り込まない。 */
export interface AuditFilterInput {
  category: AuditCategory | ''
  actor: string
  target: string
  fromDate: string
  toDate: string
}

export const EMPTY_AUDIT_FILTERS: AuditFilterInput = { category: '', actor: '', target: '', fromDate: '', toDate: '' }

/** API の絞り込みの値。from は含み、to は含まない時刻。 */
export interface AuditQuery {
  category?: AuditCategory
  actor?: string
  target?: string
  from?: string
  to?: string
}

// その日の、この端末の時刻帯での 0 時。終了日はその日の終わりまで含めたいので、翌日の 0 時を使う。
function startOfLocalDay(date: string, dayOffset = 0): string {
  // input type="date" の値は YYYY-MM-DD と決まっている。
  const [year = 0, month = 1, day = 1] = date.split('-').map(Number)
  return new Date(year, month - 1, day + dayOffset).toISOString()
}

export function toAuditQuery(input: AuditFilterInput): AuditQuery {
  return {
    category: input.category || undefined,
    actor: input.actor.trim() || undefined,
    target: input.target.trim() || undefined,
    from: input.fromDate ? startOfLocalDay(input.fromDate) : undefined,
    to: input.toDate ? startOfLocalDay(input.toDate, 1) : undefined,
  }
}

export function hasAuditFilters(input: AuditFilterInput): boolean {
  return Object.values(toAuditQuery(input)).some(value => value !== undefined)
}
