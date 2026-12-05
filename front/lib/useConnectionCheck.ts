import { useCallback, useRef, useState } from 'react'
import { api } from './api/client'
import type { ConnectionCheckInput, ConnectionCheckResult } from './api/types'

/**
 * 接続の確認 (ListBuckets を 1 回試す) の状態。inputKey は確かめた値で、
 * 画面はいまの入力と同じときだけ結果を出す (値を直したあとに古い結果を見せない)。
 */
export type ConnectionCheckState =
  | { status: 'idle' }
  | { status: 'checking'; inputKey: string }
  | { status: 'done'; inputKey: string; result: ConnectionCheckResult }
  /** 確認の要求そのものが失敗した (入力の誤り・通信の失敗)。 */
  | { status: 'requestFailed'; inputKey: string; message: string }

/** 確かめた値と今の入力を比べるための文字列。 */
export const connectionCheckInputKey = (input: ConnectionCheckInput) => JSON.stringify(input)

/** 接続の確認を走らせ、最後に頼んだ確認の結果だけを覚える。 */
export function useConnectionCheck() {
  const [check, setCheck] = useState<ConnectionCheckState>({ status: 'idle' })
  // 確認を続けて押したとき、先に返ってきた古い応答で結果を上書きしないための通し番号。
  const latestRequestRef = useRef(0)

  /** 確かめて、つながったかを返す。 */
  const runCheck = useCallback(async (input: ConnectionCheckInput): Promise<boolean> => {
    const requestNumber = ++latestRequestRef.current
    const inputKey = connectionCheckInputKey(input)
    setCheck({ status: 'checking', inputKey })
    try {
      const result = await api.checkConnection(input)
      if (requestNumber === latestRequestRef.current) setCheck({ status: 'done', inputKey, result })
      return result.ok
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : String(cause)
      if (requestNumber === latestRequestRef.current) setCheck({ status: 'requestFailed', inputKey, message })
      return false
    }
  }, [])

  return { check, runCheck }
}
