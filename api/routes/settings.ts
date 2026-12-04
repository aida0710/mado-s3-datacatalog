import type { Hono } from 'hono'
import type { Pools } from '../db.js'
import { describeAuditActivity, markAuditNoChange } from '../lib/audit-activity.js'
import { apiError } from '../lib/api-error.js'

// アプリ全体の設定 (接続に紐づかない、このアプリ全体で 1 つ)。
// 認証と操作権限は internal-app.ts で検証する。
//
// 個別キーではなく GET /settings で全件返す。設定が増えるたびに画面表示時の
// ラウンドトリップが増えるのを避けるため。値は TEXT で、型の解釈は front 側。

export interface SettingsDeps {
  pools: Pools
}

// 書き込みを許すキーと、監査ログに出す名前（画面の Features の機能の名前）。未知のキーを弾いて、
// UI のタイプミスや古いクライアントが設定表を汚さないようにする。
const WRITABLE_SETTINGS: Record<string, { label: string }> = {
  tags_enabled: { label: 'Tags' },
}

export function mountSettingsRoutes(app: Hono, deps: SettingsDeps): void {
  app.get('/settings', async c => {
    const r = await deps.pools.ro.query(`SELECT key, value FROM app_settings`)
    const out: Record<string, string> = {}
    for (const row of r.rows) out[row.key as string] = row.value as string
    return c.json(out)
  })

  app.put('/settings/:key', async c => {
    const key = c.req.param('key')
    const setting = Object.hasOwn(WRITABLE_SETTINGS, key) ? WRITABLE_SETTINGS[key] : undefined
    if (!setting) return c.json(apiError('unknown_setting', 'unknown setting key'), 400)

    const body = await c.req.json().catch(() => null) as { value?: unknown } | null
    const value = body?.value
    if (typeof value !== 'string') return c.json(apiError('invalid_request', 'value must be a string'), 400)

    // 監査ログに前後の値を残すため、書き換える前の値も同じ文で読む（CTE は更新前の表を見る）。
    const result = await deps.pools.rw.query<{ previous: string | null }>(
      `WITH previous AS (SELECT value FROM app_settings WHERE key = $1)
       INSERT INTO app_settings(key, value) VALUES ($1, $2)
         ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()
           WHERE app_settings.value IS DISTINCT FROM EXCLUDED.value
         RETURNING (SELECT value FROM previous) AS previous`,
      [key, value],
    )
    if ((result.rowCount ?? 0) === 0) {
      markAuditNoChange(c)
    } else {
      describeAuditActivity(c, {
        target: { displayName: setting.label },
        changes: [{ field: key, label: setting.label, before: result.rows[0].previous, after: value }],
      })
    }
    return c.json({ ok: true })
  })
}
