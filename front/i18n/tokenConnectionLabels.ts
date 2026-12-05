import { translate } from './translate'

/**
 * アクセストークンが許可する接続を、名前でつないだ 1 行にする。トークンの一覧と監査の詳細で同じ表記にする。
 * 名前の表を読めないあいだは ID を出す。表に無い ID (消した接続) は、ID に「見つかりません」を添える。
 */
export function tokenConnectionLabels(connections: readonly string[], connectionNames: ReadonlyMap<string, string> | null): string {
  if (connections.includes('*')) return translate('accessTokens.allConnections')
  if (!connectionNames) return connections.join(', ')
  return connections.map(id => connectionNames.get(id) ?? translate('accessTokens.connectionNotFound', { value0: id })).join(', ')
}
