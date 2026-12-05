import { translate } from './translate'

// すべての接続を許可するトークンの connections の値。
const ALL_CONNECTIONS = '*'

/** トークンが許可する接続。recordedName は監査の記録に残っている、記録した時点の名前。 */
export interface TokenConnection {
  id: string
  recordedName?: string
}

/**
 * 1 つの接続の名前。今の接続の一覧の名前を出し、一覧に無い (消した) 接続は「見つかりません」を添える。
 * 一覧を読めないあいだは、記録に残っている名前か ID を出す。
 */
function connectionLabel(connection: TokenConnection, connectionNames: ReadonlyMap<string, string> | null): string {
  const knownName = connection.recordedName ?? connection.id
  if (!connectionNames) return knownName
  return connectionNames.get(connection.id) ?? translate('accessTokens.connectionNotFound', { value0: knownName })
}

/** アクセストークンが許可する接続を、名前でつないだ 1 行にする。トークンの一覧と監査の詳細で同じ表記にする。 */
export function tokenConnectionLabels(connections: readonly TokenConnection[], connectionNames: ReadonlyMap<string, string> | null): string {
  if (connections.some(connection => connection.id === ALL_CONNECTIONS)) return translate('accessTokens.allConnections')
  return connections.map(connection => connectionLabel(connection, connectionNames)).join(', ')
}
