import type { Hono } from 'hono'
import type { Pool } from 'pg'
import { z } from 'zod'
import { requirePermission } from '../lib/rbac.js'
import { apiError, invalidRequest } from '../lib/api-error.js'
import { decodePageCursor, encodePageCursor } from '../lib/page-cursor.js'
import { AUDIT_CATEGORIES, AUDIT_CATEGORY_ACTION_PREFIXES, type AuditCategory } from '../shared/audit-categories.js'

export interface AuditRoutesDeps {
  pool: Pool
}

export const AuditEventQuery = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(50),
  cursor: z.string().min(1).optional(),
  action: z.string().min(1).max(128).optional(),
  outcome: z.literal('success').optional(),
  actorUserId: z.string().uuid().optional(),
  actorServiceAccountId: z.string().uuid().optional(),
  /** 操作の種類（ユーザー・トークン・接続など）。 */
  category: z.enum(AUDIT_CATEGORIES as [AuditCategory, ...AuditCategory[]]).optional(),
  /** 操作者の表示名・ユーザーID・トークンの名前の一部。 */
  actor: z.string().trim().min(1).max(128).optional(),
  /** 対象の名前・ID の一部。 */
  target: z.string().trim().min(1).max(256).optional(),
  /** この時刻以後（含む）。 */
  from: z.iso.datetime({ offset: true }).optional(),
  /** この時刻より前（含まない）。 */
  to: z.iso.datetime({ offset: true }).optional(),
})

/** LIKE の % _ \ を、特別な意味を持たない文字として比べる形にする。 */
function escapeLike(text: string): string {
  return text.replace(/[\\%_]/g, character => `\\${character}`)
}

/** 利用者が打った文字を含む、の LIKE の形。 */
function containsPattern(text: string): string {
  return `%${escapeLike(text)}%`
}

/** 操作の種類に入る action の LIKE の形。前置きの中の _ も文字のまま比べる。 */
function categoryPatterns(category: AuditCategory): string[] {
  return AUDIT_CATEGORY_ACTION_PREFIXES[category].map(prefix => `${escapeLike(prefix)}%`)
}

// 一覧の操作者の列と同じ名前で探す。ユーザーはユーザーIDでも探せる。
const ACTOR_LABEL_SQL = 'COALESCE(u.display_name, actor_key.name, sa.name, e.actor_type)'

// 新しい順に読むので、続きは「この ID より古いもの」。
const AuditPagePosition = z.strictObject({ beforeId: z.number().int().positive() })

export const ROUTINE_AUDIT_ACTIONS = [
  'auth.local.login',
  'auth.oidc.login',
  'auth.logout',
  'auth.session.denied',
  'audit.read',
  'storage.readme.read',
  'storage.download.raw',
  'storage.download.tar',
  'storage.download.tar-entry',
  'storage.preview.text',
  'storage.preview.image',
  // DataLineage と Team note をやめる前の記録。過去の行が既定の表示に出てこないよう、日常の操作として扱い続ける。
  'note.read',
  'lineage.read',
  'lineage.authenticate',
] as const

export function mountAuditRoutes(app: Hono, deps: AuditRoutesDeps): void {
  app.use('/audit-events', requirePermission('audit:read'))
  app.get('/audit-events', async c => {
    const parsed = AuditEventQuery.safeParse(c.req.query())
    if (!parsed.success) return c.json(invalidRequest(parsed.error), 400)
    const q = parsed.data
    const position = q.cursor === undefined ? null : decodePageCursor(q.cursor, AuditPagePosition)
    if (q.cursor !== undefined && !position) return c.json(apiError('invalid_cursor', 'invalid cursor'), 400)
    const where: string[] = []
    const values: unknown[] = []
    // sql の ? はすべて、この value を指す（同じ値を OR で何度か比べるため）。
    const add = (sql: string, value: unknown) => {
      values.push(value)
      where.push(sql.replaceAll('?', `$${values.length}`))
    }
    values.push([...ROUTINE_AUDIT_ACTIONS])
    where.push(`NOT (e.action = ANY($${values.length}::text[]))`)
    where.push(`e.outcome = 'success'`)
    if (position) add('e.id < ?', position.beforeId)
    if (q.action !== undefined) add('e.action = ?', q.action)
    if (q.outcome !== undefined) add('e.outcome = ?', q.outcome)
    if (q.actorUserId !== undefined) add('e.actor_user_id = ?', q.actorUserId)
    if (q.actorServiceAccountId !== undefined) add('e.actor_service_account_id = ?', q.actorServiceAccountId)
    if (q.category !== undefined) add('e.action LIKE ANY(?::text[])', categoryPatterns(q.category))
    if (q.actor !== undefined) add(`(${ACTOR_LABEL_SQL} ILIKE ? OR u.username ILIKE ?)`, containsPattern(q.actor))
    if (q.target !== undefined) {
      add(`(e.resource_id ILIKE ? OR e.details->'target'->>'displayName' ILIKE ?
        OR e.details->'target'->>'username' ILIKE ?)`, containsPattern(q.target))
    }
    if (q.from !== undefined) add('e.occurred_at >= ?', q.from)
    if (q.to !== undefined) add('e.occurred_at < ?', q.to)
    values.push(q.limit + 1)
    const r = await deps.pool.query(
      `SELECT e.id, e.occurred_at, e.request_id, e.actor_type, e.actor_user_id,
              e.actor_service_account_id, e.action, e.resource_type, e.resource_id,
              e.outcome, e.ip_address, e.user_agent, e.details,
              ${ACTOR_LABEL_SQL} AS actor_label
         FROM audit_events e
         LEFT JOIN auth_users u ON u.id = e.actor_user_id
         LEFT JOIN service_accounts sa ON sa.id = e.actor_service_account_id
         LEFT JOIN service_account_keys actor_key ON actor_key.service_account_id = e.actor_service_account_id
           AND actor_key.id::text = e.details->>'keyId'
        ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
        ORDER BY e.id DESC LIMIT $${values.length}`,
      values,
    )
    const hasMore = r.rows.length > q.limit
    const events = hasMore ? r.rows.slice(0, q.limit) : r.rows
    const last = events.at(-1)
    return c.json({ events, nextCursor: hasMore && last ? encodePageCursor({ beforeId: Number(last.id) }) : null })
  })
}
