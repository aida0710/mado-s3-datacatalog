import type { AuditChange } from './audit-activity.js'
import type { AccessToken } from './access-token-types.js'

// 監査の詳細に「項目: 前 → 後」で残す項目と、その名前。名前は Access Tokens の画面の項目名にそろえる。
const TOKEN_FIELD_LABELS = {
  name: '名前',
  description: '用途のメモ',
  permissions: '許可する操作',
  connections: '許可する接続',
  expiresAt: '有効期限',
  status: '状態',
} as const satisfies Partial<Record<keyof AccessToken, string>>

type AuditedTokenField = keyof typeof TOKEN_FIELD_LABELS

// 空の値は「無い」と同じに扱い、作成のときに空の項目まで並べない。
function auditValue(token: AccessToken | null, field: AuditedTokenField): unknown {
  const value = token?.[field] ?? null
  if (value instanceof Date) return value.toISOString()
  if (value === '' || (Array.isArray(value) && value.length === 0)) return null
  return value
}

/** 変わった項目だけを、前と後の値で返す。作成は before を、削除は after を null にする。 */
export function accessTokenChanges(before: AccessToken | null, after: AccessToken | null): AuditChange[] {
  return (Object.keys(TOKEN_FIELD_LABELS) as AuditedTokenField[]).flatMap(field => {
    const previous = auditValue(before, field)
    const next = auditValue(after, field)
    if (JSON.stringify(previous) === JSON.stringify(next)) return []
    return [{ field, label: TOKEN_FIELD_LABELS[field], before: previous, after: next }]
  })
}

/** 再発行で変わるのは値だけなので、値を作り直したことを1行で残す。値そのものは残さない。 */
export const TOKEN_REGENERATED_CHANGE: AuditChange = { field: 'token', label: 'トークンの値', before: null, after: '再発行' }
