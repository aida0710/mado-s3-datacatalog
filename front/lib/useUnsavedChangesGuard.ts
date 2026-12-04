import { useCallback, useEffect, useRef } from 'react'
import { useBlocker } from 'react-router-dom'

/**
 * 保存していない変更がある間、ページを離れる前に確かめる。
 * - タブを閉じる・再読み込み・外のサイトへ移るときは、ブラウザの beforeunload の確認を出す
 * - 画面の中の移動 (リンク、戻る・進む、キャンセルのボタン) は useBlocker で止め、confirm で確かめる
 * data router (createBrowserRouter) の中でだけ使える。
 *
 * 保存が済んだあとの移動は確かめない。保存の直後に allowNextNavigation を呼ぶ。
 */
export function useUnsavedChangesGuard(dirty: boolean, message: string): { allowNextNavigation: () => void } {
  // 保存の直後の移動を止めないための印。state だと blocker の関数が古い値を読むので ref で持つ。
  const allowedRef = useRef(false)

  useEffect(() => {
    if (!dirty) return
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      // Chrome などは returnValue に空文字を入れると標準の確認を出す。
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  const blocker = useBlocker(({ currentLocation, nextLocation }) =>
    !allowedRef.current && dirty && currentLocation.pathname !== nextLocation.pathname)

  useEffect(() => {
    if (blocker.state !== 'blocked') return
    if (window.confirm(message)) blocker.proceed()
    else blocker.reset()
  }, [blocker, message])

  const allowNextNavigation = useCallback(() => { allowedRef.current = true }, [])
  return { allowNextNavigation }
}
