import { useQuery } from '@mado/design-system/react'
import { connectionsClient } from './api/connections-client'

/** 接続の ID から名前を引く表。一覧を読めないあいだ（読み込み中・失敗・権限が無い）は null。 */
export function useConnectionNames(): ReadonlyMap<string, string> | null {
  const connections = useQuery({ key: 'connections', load: () => connectionsClient.listConnections() })
  return connections.value ? new Map(connections.value.map(connection => [connection.id, connection.name])) : null
}
