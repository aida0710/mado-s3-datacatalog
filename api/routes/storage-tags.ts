import type { Context, Hono } from 'hono'
import { z } from 'zod'
import { nanoid } from 'nanoid'
import type { Pools } from '../db.js'
import { describeAuditActivity, markAuditNoChange, type AuditChange } from '../lib/audit-activity.js'
import { describeStorageLocation } from '../lib/audit-targets.js'
import { apiError, invalidRequest } from '../lib/api-error.js'
import { TAG_NAME_MAX_LENGTH } from '../shared/schemas/tag-settings.js'
import { BucketName } from './_storageRequest.js'

// 認証と操作権限は internal-app.ts の共通ガードで検証する。

export interface StorageTagsDeps {
  pools: Pools
}

const ColorSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'color must be #RRGGBB')

// 画面にそのまま出る文なので、zod の既定の文 (Too big: expected string to have <=32 characters) ではなく上限を書く。
const TAG_NAME_LENGTH_MESSAGE = `tag name must be 1-${TAG_NAME_MAX_LENGTH} characters`
const NameSchema = z.string().min(1, TAG_NAME_LENGTH_MESSAGE).max(TAG_NAME_MAX_LENGTH, TAG_NAME_LENGTH_MESSAGE)

export const TagCreateBody = z.object({
  name: NameSchema,
  color: ColorSchema,
})

export const TagUpdateBody = z.object({
  name: NameSchema.optional(),
  color: ColorSchema.optional(),
})

/** 名前が重なったときの文。どのタグと重なったかを書く。 */
function duplicateNameError(name: string) {
  return apiError('already_exists', `a tag named "${name}" already exists`)
}

const TargetKindSchema = z.enum(['bucket', 'prefix', 'file'])

export const TagAssignmentBody = z.object({
  bucket: BucketName,
  kind: TargetKindSchema,
  path: z.string(),
  tagId: z.string().min(1),
})

// kind='bucket' は対象がバケット自体 1 つなので path を '' に固定する。
// 呼び出し側が何を渡しても同じキーに正規化することで、
// バケット自体のタグが複数の path に分裂しないようにする。
function normalizePath(kind: z.infer<typeof TargetKindSchema>, path: string): string {
  return kind === 'bucket' ? '' : path
}

interface TagRow {
  id: string
  name: string
  color: string
}

// 監査の詳細に「項目: 前 → 後」で残す項目の名前。Tags の設定の画面の項目名にそろえる。
const TAG_FIELD_LABELS = { name: '名前', color: '色' } as const

function tagChanges(before: Pick<TagRow, 'name' | 'color'>, after: Pick<TagRow, 'name' | 'color'>): AuditChange[] {
  return (['name', 'color'] as const)
    .filter(field => before[field] !== after[field])
    .map(field => ({ field, label: TAG_FIELD_LABELS[field], before: before[field], after: after[field] }))
}

/** 割り当ての監査は、対象を場所に、付けた・外したタグを「タグ: 前 → 後」にする。 */
async function describeTagAssignment(c: Context, deps: StorageTagsDeps, input: {
  connectionId: string
  assignment: z.infer<typeof TagAssignmentBody>
  assigned: boolean
}): Promise<void> {
  const { connectionId, assignment, assigned } = input
  const tag = await deps.pools.ro.query<{ name: string }>('SELECT name FROM storage_tags WHERE id = $1', [assignment.tagId])
  const tagName = tag.rows[0]?.name ?? assignment.tagId
  describeAuditActivity(c, {
    target: {
      displayName: await describeStorageLocation(deps.pools.ro, {
        connectionId, bucket: assignment.bucket, path: normalizePath(assignment.kind, assignment.path),
      }),
    },
    changes: [{ field: 'tag', label: 'タグ', before: assigned ? null : tagName, after: assigned ? tagName : null }],
  })
}

export function mountStorageTagsRoutes(app: Hono, deps: StorageTagsDeps): void {
  app.get('/tags', async c => {
    const r = await deps.pools.ro.query<TagRow & { assignment_count: number }>(
      `SELECT t.id, t.name, t.color, count(a.tag_id)::int AS assignment_count
         FROM storage_tags t
         LEFT JOIN storage_tag_assignments a ON a.tag_id = t.id
         GROUP BY t.id
         ORDER BY t.name`,
    )
    return c.json(r.rows)
  })

  app.post('/tags', async c => {
    const parsed = TagCreateBody.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return c.json(invalidRequest(parsed.error), 400)
    const { name, color } = parsed.data
    const id = nanoid(10)
    try {
      const r = await deps.pools.rw.query<TagRow>(
        `INSERT INTO storage_tags (id, name, color) VALUES ($1, $2, $3)
         RETURNING id, name, color`,
        [id, name, color],
      )
      describeAuditActivity(c, { target: { displayName: name } })
      return c.json(r.rows[0])
    } catch (e) {
      const msg = (e as Error).message
      if (msg.includes('storage_tags_name_key') || msg.includes('duplicate key')) {
        return c.json(duplicateNameError(name), 409)
      }
      throw e
    }
  })

  app.put('/tags/:id', async c => {
    const id = c.req.param('id')
    const parsed = TagUpdateBody.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return c.json(invalidRequest(parsed.error), 400)
    const u = parsed.data

    const sets: string[] = []
    const values: unknown[] = []
    let i = 1
    if (u.name !== undefined)  { sets.push(`name = $${i++}`);  values.push(u.name) }
    if (u.color !== undefined) { sets.push(`color = $${i++}`); values.push(u.color) }
    if (sets.length === 0) {
      const r = await deps.pools.ro.query<TagRow>(
        `SELECT id, name, color FROM storage_tags WHERE id = $1`, [id],
      )
      if (!r.rows[0]) return c.json(apiError('not_found', 'not found'), 404)
      markAuditNoChange(c)
      return c.json(r.rows[0])
    }
    values.push(id)
    try {
      // 監査に前後の値を残すため、変える前の値も同じ文で読む (CTE は更新前の表を見る)。
      const r = await deps.pools.rw.query<TagRow & { previous_name: string; previous_color: string }>(
        `WITH previous AS (SELECT name, color FROM storage_tags WHERE id = $${i})
         UPDATE storage_tags SET ${sets.join(', ')} WHERE id = $${i}
           AND (${u.name !== undefined ? `name IS DISTINCT FROM $1` : 'FALSE'}
                OR ${u.color !== undefined ? `color IS DISTINCT FROM $${u.name !== undefined ? 2 : 1}` : 'FALSE'})
         RETURNING id, name, color,
                   (SELECT name FROM previous) AS previous_name, (SELECT color FROM previous) AS previous_color`,
        values,
      )
      if (!r.rows[0]) {
        const current = await deps.pools.ro.query<TagRow>(
          `SELECT id, name, color FROM storage_tags WHERE id = $1`, [id],
        )
        if (!current.rows[0]) return c.json(apiError('not_found', 'not found'), 404)
        markAuditNoChange(c)
        return c.json(current.rows[0])
      }
      const { previous_name: previousName, previous_color: previousColor, ...updated } = r.rows[0]
      describeAuditActivity(c, {
        target: { displayName: updated.name },
        changes: tagChanges({ name: previousName, color: previousColor }, updated),
      })
      return c.json(updated)
    } catch (e) {
      const msg = (e as Error).message
      if (msg.includes('storage_tags_name_key') || msg.includes('duplicate key')) {
        // 名前を変えたときだけ重なる (色だけの変更では起きない)。
        return c.json(duplicateNameError(u.name ?? ''), 409)
      }
      throw e
    }
  })

  app.delete('/tags/:id', async c => {
    const id = c.req.param('id')
    // 消したあとは名前を引けないので、消した行の名前を監査に残す。
    const r = await deps.pools.rw.query<{ name: string }>(`DELETE FROM storage_tags WHERE id = $1 RETURNING name`, [id])
    if (!r.rows[0]) return c.json(apiError('not_found', 'not found'), 404)
    describeAuditActivity(c, { target: { displayName: r.rows[0].name } })
    return c.json({ ok: true })
  })

  app.get('/storage/:connectionId/tags', async c => {
    const connectionId = c.req.param('connectionId')
    const bucket = c.req.query('bucket')
    if (!bucket) return c.json(apiError('invalid_request', 'bucket is required'), 400)
    const kindRaw = c.req.query('kind')
    const kindParsed = TargetKindSchema.safeParse(kindRaw)
    if (!kindParsed.success) return c.json(apiError('invalid_request', 'kind must be bucket|prefix|file'), 400)
    const kind = kindParsed.data
    const paths = c.req.queries('paths') ?? []
    if (paths.length === 0) return c.json({})

    const r = await deps.pools.ro.query<{ target_path: string; tag_id: string }>(
      `SELECT target_path, tag_id FROM storage_tag_assignments
         WHERE connection_id = $1 AND bucket = $2 AND target_kind = $3
           AND target_path = ANY($4::text[])`,
      [connectionId, bucket, kind, paths.map(p => normalizePath(kind, p))],
    )
    const out: Record<string, string[]> = {}
    for (const row of r.rows) {
      (out[row.target_path] ??= []).push(row.tag_id)
    }
    return c.json(out)
  })

  app.put('/storage/:connectionId/tags', async c => {
    const connectionId = c.req.param('connectionId')
    const parsed = TagAssignmentBody.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return c.json(invalidRequest(parsed.error), 400)
    const { bucket, kind, path, tagId } = parsed.data
    const result = await deps.pools.rw.query(
      `INSERT INTO storage_tag_assignments (tag_id, connection_id, bucket, target_kind, target_path)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (connection_id, bucket, target_kind, target_path, tag_id) DO NOTHING`,
      [tagId, connectionId, bucket, kind, normalizePath(kind, path)],
    )
    if ((result.rowCount ?? 0) === 0) markAuditNoChange(c)
    else await describeTagAssignment(c, deps, { connectionId, assignment: parsed.data, assigned: true })
    return c.json({ ok: true })
  })

  app.delete('/storage/:connectionId/tags', async c => {
    const connectionId = c.req.param('connectionId')
    const parsed = TagAssignmentBody.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return c.json(invalidRequest(parsed.error), 400)
    const { bucket, kind, path, tagId } = parsed.data
    const result = await deps.pools.rw.query(
      `DELETE FROM storage_tag_assignments
         WHERE tag_id = $1 AND connection_id = $2 AND bucket = $3
           AND target_kind = $4 AND target_path = $5`,
      [tagId, connectionId, bucket, kind, normalizePath(kind, path)],
    )
    if ((result.rowCount ?? 0) === 0) markAuditNoChange(c)
    else await describeTagAssignment(c, deps, { connectionId, assignment: parsed.data, assigned: false })
    return c.json({ ok: true })
  })

  app.get('/storage/:connectionId/tags/search', async c => {
    const connectionId = c.req.param('connectionId')
    const tagIds = c.req.queries('tagId') ?? []
    if (tagIds.length === 0) return c.json([])

    const r = await deps.pools.ro.query<{
      tag_id: string; bucket: string; target_kind: string; target_path: string
    }>(
      `SELECT tag_id, bucket, target_kind, target_path
         FROM storage_tag_assignments
         WHERE connection_id = $1 AND tag_id = ANY($2::text[])
         ORDER BY bucket, target_path, target_kind`,
      [connectionId, tagIds],
    )
    return c.json(r.rows.map(row => ({
      tagId: row.tag_id,
      bucket: row.bucket,
      kind: row.target_kind,
      path: row.target_path,
    })))
  })
}
