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

// すべての接続を許可するトークンの connections の値。画面 (auditLabels.ts) が「すべての接続」と書くので、そのまま残す。
const ALL_CONNECTIONS = '*'

/** 許可する接続を「名前 (ID)」で書く。ID だけだと、消した接続が何だったか、あとから分からない。名前が分からなければ ID だけ。 */
function connectionLabels(value: unknown, connectionNames: ReadonlyMap<string, string>): unknown {
  if (!Array.isArray(value)) return value
  return value.map(id => {
    const name = id === ALL_CONNECTIONS ? undefined : connectionNames.get(id)
    return name === undefined ? id : `${name} (${id})`
  })
}

/** 許可する接続の ID のうち、名前を引くもの (前と後のどちらかにあるもの)。 */
export function tokenConnectionIds(...tokens: Array<AccessToken | null>): string[] {
  return [...new Set(tokens.flatMap(token => token?.connections ?? []))].filter(id => id !== ALL_CONNECTIONS)
}

/**
 * 変わった項目だけを、前と後の値で返す。作成は before を、削除は after を null にする。
 * 許可する接続は ID で比べ (接続の名前を変えただけでは変わったことにしない)、記録する時点の名前を添えて残す。
 */
export function accessTokenChanges(
  before: AccessToken | null,
  after: AccessToken | null,
  connectionNames: ReadonlyMap<string, string>,
): AuditChange[] {
  return (Object.keys(TOKEN_FIELD_LABELS) as AuditedTokenField[]).flatMap(field => {
    const previous = auditValue(before, field)
    const next = auditValue(after, field)
    if (JSON.stringify(previous) === JSON.stringify(next)) return []
    const recorded = (value: unknown) => field === 'connections' ? connectionLabels(value, connectionNames) : value
    return [{ field, label: TOKEN_FIELD_LABELS[field], before: recorded(previous), after: recorded(next) }]
  })
}

/** 再発行で変わるのは値だけなので、値を作り直したことを1行で残す。値そのものは残さない。 */
export const TOKEN_REGENERATED_CHANGE: AuditChange = { field: 'token', label: 'トークンの値', before: null, after: '再発行' }
