import { useMemo } from 'react'
import { useQuery } from '@mado/design-system/react'
import { connectionsClient } from './api/connections-client'

const NO_CONNECTION_NAMES: ReadonlyMap<string, string> = new Map()

/**
 * 接続 ID から接続名への対応。画面下のドックは Storage の画面の外にあり、別の接続のファイルも
 * 並ぶので、接続の一覧を読んで名前を引く。enabled が false の間 (ドックが空) は読まない。
 * 読めない間や読めなかったときは空で、呼ぶ側は接続名を出さずにバケットとフォルダだけを出す。
 */
export function useConnectionNames(enabled: boolean): ReadonlyMap<string, string> {
  const connections = useQuery({
    key: enabled ? 'connections' : null,
    load: () => connectionsClient.listConnections(),
  })
  return useMemo(
    () => connections.value ? new Map(connections.value.map(({ id, name }) => [id, name])) : NO_CONNECTION_NAMES,
    [connections.value],
  )
}
