import {
  DeleteObjectCommand,
  GetObjectCommand,
  NoSuchKey,
  PutObjectCommand,
} from '@aws-sdk/client-s3'
import type { Hono } from 'hono'
import { z } from 'zod'
import type { Pools } from '../db.js'
import { getRequestPrincipal } from '../lib/rbac.js'
import { principalEditor, principalUserId } from '../lib/principal-actor.js'
import { describeAuditActivity, markAuditNoChange } from '../lib/audit-activity.js'
import { describeStorageLocation } from '../lib/audit-targets.js'
import { explainStorageError } from '../lib/storageError.js'
import type { ResponseCache } from '../lib/storage-cache.js'
import { BucketName, rejectImpossibleBucketName, resolveStorageOrFail, type GetStorage } from './_storageRequest.js'
import { apiError, invalidRequest } from '../lib/api-error.js'
import { escapeLikePattern, README_SEARCH_EXCERPT_MARGIN, readmeSearchSnippet } from '../lib/readme-search-snippet.js'

export interface StorageReadmeDeps {
  getStorage: GetStorage
  pools: Pools
  /** 一覧の応答キャッシュ。README.md の作成/更新で一覧の中身が変わるため、
   *  書き込み後に該当 prefix を捨てる。失敗は内部で握りつぶされる。 */
  cache: ResponseCache
}

// 画面から保存できる README の長さ (JavaScript の文字列の長さ = UTF-16 の単位の数)。
const README_BODY_MAX_LENGTH = 1_000_000
// 読み出す README の上限。UTF-16 の 1 単位は UTF-8 で 3 バイトまで (4 バイトの文字は 2 単位) なので、
// 画面から保存した README は必ずこれに収まる。S3 に直接置かれたそれより大きい README を丸ごと
// メモリに読むと、API のメモリを使い果たせるので読まない。
export const README_MAX_BYTES = README_BODY_MAX_LENGTH * 3

export const ReadmePutBody = z.object({
  bucket: BucketName,
  prefix: z.string(),       // '' (ルート) または '/' で終わる
  body: z.string().max(README_BODY_MAX_LENGTH),
}).strict()

const readmeWriteTails = new Map<string, Promise<void>>()

async function withReadmeWriteLock<T>(key: string, operation: () => Promise<T>): Promise<T> {
  const previous = readmeWriteTails.get(key) ?? Promise.resolve()
  let release!: () => void
  const current = new Promise<void>(resolve => { release = resolve })
  const tail = previous.then(() => current)
  readmeWriteTails.set(key, tail)
  await previous
  try {
    return await operation()
  } finally {
    release()
    if (readmeWriteTails.get(key) === tail) readmeWriteTails.delete(key)
  }
}

type ReadmeObject = { Body?: unknown; ContentLength?: number }

/**
 * README の本文を README_MAX_BYTES まで読む。超えるなら null。S3 が大きさを返すときは読む前に断り、
 * 返さない・違う大きさを返す置き場でも、読んだ量が上限を超えた所でやめる (ループを抜けると
 * ストリームは破棄され、残りを取りに行かない)。
 */
async function readReadmeBody(object: ReadmeObject): Promise<string | null> {
  const stream = object.Body as NodeJS.ReadableStream & { destroy?: () => void }
  if (object.ContentLength != null && object.ContentLength > README_MAX_BYTES) {
    stream.destroy?.()
    return null
  }
  const chunks: Buffer[] = []
  let total = 0
  for await (const chunk of stream) {
    const buffer = chunk as Buffer
    total += buffer.byteLength
    if (total > README_MAX_BYTES) return null
    chunks.push(buffer)
  }
  return Buffer.concat(chunks).toString('utf-8')
}

export function mountStorageReadmeRoutes(app: Hono, deps: StorageReadmeDeps): void {
  app.get('/storage/:connectionId/readme', async c => {
    const r = await resolveStorageOrFail(c, deps.getStorage)
    if (r instanceof Response) return r
    const storage = r
    const connectionId = c.req.param('connectionId')
    const bucket = c.req.query('bucket')
    if (!bucket) return c.json(apiError('invalid_request', 'bucket is required'), 400)
    const invalidBucket = rejectImpossibleBucketName(c, bucket)
    if (invalidBucket) return invalidBucket
    const prefix = c.req.query('prefix') ?? ''
    const Key = prefix + 'README.md'

    // S3 GetObject と meta SELECT を並列に実行する (元は S3 → 成功時のみ DB の
    // sequential)。README が存在する prefix で 1 ラウンドトリップ分のレイテンシを
    // 削れるのと、ストレージが MinIO 等でローカル DB と同程度の RTT のときに効く。
    // has_history: README が無くても (消したあとも) 履歴があれば、画面は履歴の入口を残す。
    type MetaRow = {
      last_editor: string | null; last_edited_at: Date | null; size_bytes: number | null; has_history: boolean
    }
    const metaQuery = deps.pools.ro.query<MetaRow>(
      `SELECT m.last_editor, m.last_edited_at, m.size_bytes,
              EXISTS (SELECT 1 FROM storage_readme_history h
                        WHERE h.connection_id=$1 AND h.bucket=$2 AND h.prefix=$3) AS has_history
         FROM (SELECT 1) AS one
         LEFT JOIN storage_readme_meta m
           ON m.connection_id=$1 AND m.bucket=$2 AND m.prefix=$3`,
      [connectionId, bucket, prefix]
    )
    const s3Promise = storage
      .send(new GetObjectCommand({ Bucket: bucket, Key }))
      .then(out => readReadmeBody(out))
      .then(body => body === null ? { kind: 'too_large' as const } : { kind: 'ok' as const, body })
      .catch((e: unknown) => {
        if (e instanceof NoSuchKey) return { kind: 'absent' as const }
        throw e
      })
    const [s3Result, metaResult] = await Promise.all([s3Promise, metaQuery])
    const m = metaResult.rows[0]
    const hasHistory = m?.has_history ?? false
    if (s3Result.kind === 'absent') return c.json({ exists: false, has_history: hasHistory })
    if (s3Result.kind === 'too_large') {
      return c.json(apiError('readme_too_large', `README.md is larger than ${README_MAX_BYTES} bytes, so it is not shown`), 413)
    }
    const body = s3Result.body
    return c.json({
      exists: true,
      body,
      last_editor: m?.last_editor ?? null,
      last_edited_at: m?.last_edited_at?.toISOString() ?? null,
      size_bytes: m?.size_bytes ?? Buffer.byteLength(body, 'utf-8'),
      has_history: hasHistory,
    })
  })

  // 本文が空 (空白だけを含む) なら README.md を消す。0 バイトの README を置いても画面に何も出ず、
  // 「README がある」ことにだけなって紛らわしいため。消したことも履歴に空の本文として残す。
  app.put('/storage/:connectionId/readme', async c => {
    const r = await resolveStorageOrFail(c, deps.getStorage)
    if (r instanceof Response) return r
    const storage = r
    const connectionId = c.req.param('connectionId')
    const parsed = ReadmePutBody.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) {
      return c.json(invalidRequest(parsed.error), 400)
    }
    const { bucket, prefix } = parsed.data
    const principal = getRequestPrincipal(c)
    if (!principal) return c.json(apiError('authentication_required', 'unauthorized'), 401)
    const editor = principalEditor(principal)
    const actorUserId = principalUserId(principal)
    const deleting = parsed.data.body.trim() === ''
    const body = deleting ? '' : parsed.data.body
    const Key = prefix + 'README.md'
    const buf = Buffer.from(body, 'utf-8')
    return withReadmeWriteLock(`${connectionId}\0${bucket}\0${Key}`, async () => {
      // S3 I/O中はDB connectionを保持しない。同じobjectへのMado内のPUTだけを
      // 直列化し、本文が同じならS3・履歴・監査をいずれも増やさない。
      // 監査の詳細に、前と後の大きさ (作成は前が無く、削除は後が無い) を残す。
      let previousSizeBytes: number | null = null
      try {
        let currentBody: string | null = null
        let exists = true
        try {
          const current = await storage.send(new GetObjectCommand({ Bucket: bucket, Key }))
          previousSizeBytes = current.ContentLength ?? null
          // 上限を超える今の README は、保存する本文 (上限以内) と同じではありえないので比べずに上書きする。
          currentBody = await readReadmeBody(current)
        } catch (e) {
          if (!(e instanceof NoSuchKey)) throw e
          exists = false
        }
        // 無い README を消す・同じ本文で保存するのは、何も変えない。
        if (deleting ? !exists : currentBody === body) {
          markAuditNoChange(c)
          return c.json({ ok: true, size_bytes: buf.byteLength })
        }
        await storage.send(deleting
          ? new DeleteObjectCommand({ Bucket: bucket, Key })
          : new PutObjectCommand({ Bucket: bucket, Key, Body: buf, ContentType: 'text/markdown' }))
      } catch (e) {
        const status = (e as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode
        console.error('storage README write failed', { name: e instanceof Error ? e.name : 'unknown', status })
        // 鍵が書き込みを許さない (403)・バケットが無いなどは、一覧や README の取得と同じコードと文で返す。
        // この try の中はどれも S3 とのやり取りなので、見分けられない失敗も storage_request_failed にする。
        const explained = explainStorageError(e)
        if (explained) return c.json(apiError(explained.code, explained.message), explained.status)
        return c.json(apiError('storage_request_failed', 'storage request failed'), 500)
      }
      describeAuditActivity(c, {
        target: { displayName: await describeStorageLocation(deps.pools.ro, { connectionId, bucket, path: Key }) },
        changes: [{ field: 'sizeBytes', label: 'サイズ (バイト)', before: previousSizeBytes, after: deleting ? null : buf.byteLength }],
      })

      // README.md が一覧に現れる / 消えるので、S3 PUT直後にcacheを捨てる。
      await deps.cache.invalidateScope(connectionId, bucket, prefix)

      // S3 I/O後にだけDB connectionを借り、historyとmetaを一緒に更新する。
      // meta は今ある README の最終編集なので、消したら行ごと消す。
      const client = await deps.pools.rw.connect()
      try {
        await client.query('BEGIN')
        await client.query(
          `INSERT INTO storage_readme_history
             (connection_id, bucket, prefix, body, size_bytes, editor, actor_user_id)
           VALUES($1,$2,$3,$4,$5,$6,$7)`,
          [connectionId, bucket, prefix, body, buf.byteLength, editor, actorUserId]
        )
        if (deleting) {
          await client.query(
            `DELETE FROM storage_readme_meta WHERE connection_id=$1 AND bucket=$2 AND prefix=$3`,
            [connectionId, bucket, prefix]
          )
        } else {
          await client.query(
            `INSERT INTO storage_readme_meta
               (connection_id, bucket, prefix, last_editor, last_editor_user_id, last_edited_at, size_bytes)
             VALUES($1,$2,$3,$4,$5, now(), $6)
             ON CONFLICT (connection_id, bucket, prefix) DO UPDATE
               SET last_editor    = EXCLUDED.last_editor,
                   last_editor_user_id = EXCLUDED.last_editor_user_id,
                   last_edited_at = EXCLUDED.last_edited_at,
                   size_bytes     = EXCLUDED.size_bytes`,
            [connectionId, bucket, prefix, editor, actorUserId, buf.byteLength]
          )
        }
        await client.query('COMMIT')
      } catch (e) {
        await client.query('ROLLBACK').catch(() => {})
        console.error(JSON.stringify({
          ev: 'storage.readme.meta_failed',
          connectionId, bucket, prefix, editor,
          errorName: e instanceof Error ? e.name : 'unknown',
        }))
        return c.json({ ok: true, meta_stale: true, size_bytes: buf.byteLength })
      } finally {
        client.release()
      }
      return c.json({ ok: true, size_bytes: buf.byteLength })
    })
  })

  // 編集履歴 (path 単位)。
  // GET /storage/:connectionId/readme/history?bucket=&prefix=&limit=
  // ?prefix は GET /storage/:connectionId/readme と同じセマンティクスで '' (= バケット直下) も許容。
  app.get('/storage/:connectionId/readme/history', async c => {
    const connectionId = c.req.param('connectionId')
    const bucket = c.req.query('bucket')
    if (!bucket) return c.json(apiError('invalid_request', 'bucket is required'), 400)
    const prefix = c.req.query('prefix') ?? ''
    const limitRaw = parseInt(c.req.query('limit') ?? '50', 10)
    const limit = Math.max(1, Math.min(Number.isFinite(limitRaw) ? limitRaw : 50, 200))
    const r = await deps.pools.ro.query<{
      id: string; editor: string; edited_at: Date; size_bytes: number
    }>(
      `SELECT id, editor, edited_at, size_bytes
         FROM storage_readme_history
         WHERE connection_id=$1 AND bucket=$2 AND prefix=$3
         ORDER BY edited_at DESC, id DESC
         LIMIT $4`,
      [connectionId, bucket, prefix, limit]
    )
    return c.json({
      versions: r.rows.map(row => ({
        id: Number(row.id),
        editor: row.editor,
        edited_at: row.edited_at.toISOString(),
        size_bytes: row.size_bytes,
      })),
    })
  })

  // 特定版の本文を返す。
  // GET /storage/:connectionId/readme/history/:id
  app.get('/storage/:connectionId/readme/history/:id', async c => {
    const connectionId = c.req.param('connectionId')
    const id = c.req.param('id')
    if (!/^\d+$/.test(id)) return c.json(apiError('invalid_request', 'id must be integer'), 400)
    const r = await deps.pools.ro.query<{
      bucket: string; prefix: string; body: string;
      editor: string; edited_at: Date; size_bytes: number
    }>(
      `SELECT bucket, prefix, body, editor, edited_at, size_bytes
         FROM storage_readme_history
         WHERE id=$1 AND connection_id=$2`,
      [id, connectionId]
    )
    if (!r.rows[0]) return c.json(apiError('not_found', 'not found'), 404)
    const row = r.rows[0]
    return c.json({
      id: Number(id),
      bucket: row.bucket,
      prefix: row.prefix,
      body: row.body,
      editor: row.editor,
      edited_at: row.edited_at.toISOString(),
      size_bytes: row.size_bytes,
    })
  })

  // 接続内の README 全本文に対するカジュアル全文検索 (現在版のみ対象)。
  // GET /storage/:connectionId/readmes/search?q=...&limit=50
  // pg_trgm の gin_trgm_ops index で LIKE '%q%' が高速。日本語も bigram で
  // 動く (完璧ではないが lab 規模では実用的)。
  app.get('/storage/:connectionId/readmes/search', async c => {
    const connectionId = c.req.param('connectionId')
    const q = (c.req.query('q') ?? '').trim()
    if (q.length < 2) return c.json(apiError('invalid_request', 'q must be at least 2 chars'), 400)
    const limitRaw = parseInt(c.req.query('limit') ?? '50', 10)
    const limit = Math.max(1, Math.min(Number.isFinite(limitRaw) ? limitRaw : 50, 200))

    // 「現在版だけを検索対象に」: 古い版に文字列が含まれていても、最新版に
    // 無ければヒットさせない。DISTINCT ON で先に最新版を全部取り、外側で
    // ILIKE をかける (WHERE を先に効かせると古い版が拾われる)。
    // id DESC を tiebreaker に置く: 同一 transaction で複数 INSERT して
    // edited_at が同値になっても、より大きい id (= 後の INSERT) が最新扱い。
    // 入力の % _ は LIKE の記号ではなく文字として探す。
    // excerpt: 一致の前後だけを切り出して返す (抜粋はそこから作る。本文を丸ごと運ばない)。
    const r = await deps.pools.ro.query<{
      bucket: string; prefix: string; editor: string;
      edited_at: Date; size_bytes: number; excerpt: string
    }>(
      `SELECT bucket, prefix, editor, edited_at, size_bytes,
              substr(body, greatest(strpos(lower(body), lower($2)) - $5, 1), char_length($2) + 2 * $5) AS excerpt
         FROM (
           SELECT DISTINCT ON (bucket, prefix)
                  bucket, prefix, body, editor, edited_at, size_bytes
             FROM storage_readme_history
             WHERE connection_id = $1
             ORDER BY bucket, prefix, edited_at DESC, id DESC
         ) latest
       WHERE body ILIKE '%' || $3 || '%' ESCAPE '\\'
       ORDER BY edited_at DESC
       LIMIT $4`,
      [connectionId, q, escapeLikePattern(q), limit, README_SEARCH_EXCERPT_MARGIN]
    )
    return c.json({
      hits: r.rows.map(row => ({
        bucket: row.bucket,
        prefix: row.prefix,
        editor: row.editor,
        edited_at: row.edited_at.toISOString(),
        size_bytes: row.size_bytes,
        snippet: readmeSearchSnippet(row.excerpt, q),
      })),
    })
  })
}
