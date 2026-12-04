// 監査ログを操作の種類で絞り込むときの分け方。APIの絞り込みと、画面の選択肢で共有する。
// 値は、その種類に入る操作の名前（action）の前置き。
export const AUDIT_CATEGORY_ACTION_PREFIXES = {
  users: ['user.', 'auth.'],
  accessTokens: ['access_token.', 'service_account.'],
  connections: ['connection.'],
  tags: ['tag.', 'storage.tag.'],
  readme: ['storage.readme.'],
  settings: ['setting.', 'pricing.'],
  // 走査・容量の取得・お気に入り・ジョブの中断など、Storage の画面からの操作。
  storage: ['storage.scan.', 'storage.capacity.', 'storage.favorite.', 'job.'],
} as const

export type AuditCategory = keyof typeof AUDIT_CATEGORY_ACTION_PREFIXES
export const AUDIT_CATEGORIES = Object.keys(AUDIT_CATEGORY_ACTION_PREFIXES) as AuditCategory[]
