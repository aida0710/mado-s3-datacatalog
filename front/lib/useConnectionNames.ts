import { useMemo } from 'react'
import { useQuery } from '@mado/design-system/react'
import { connectionsClient } from './api/connections-client'

/**
 * 接続の ID から名前を引く表。一覧を読めないあいだ（読み込み中・失敗・権限が無い）は null で、
 * 呼ぶ側は「名前が分からない」と「その ID の接続が無い」を区別できる。
 * enabled が false のあいだは一覧を読まない（引く相手がまだ無い画面のため）。
 */
export function useConnectionNames(enabled = true): ReadonlyMap<string, string> | null {
  const connections = useQuery({
    key: enabled ? 'connections' : null,
    load: () => connectionsClient.listConnections(),
  })
  return useMemo(
    () => connections.value ? new Map(connections.value.map(({ id, name }) => [id, name])) : null,
    [connections.value],
  )
}
