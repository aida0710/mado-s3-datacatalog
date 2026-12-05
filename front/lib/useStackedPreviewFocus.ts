import { useCallback, useEffect, useRef } from 'react'
import { narrowerThan } from '@mado/design-system/layout'
import { useMediaQuery } from '@mado/design-system/react'

/**
 * 900px 未満ではプレビューが一覧の下に積まれ、行を押しても画面の外で開く。そこで開いたファイルが
 * 変わるたびにプレビューまで送り、見出しへフォーカスを移す (読み上げにも開いたことが伝わる)。
 * returnToList は、押した行へ戻ってフォーカスも戻す (閉じるのは呼ぶ側)。900px 以上は一覧の横に並ぶので
 * 何もしない。
 *
 * openedKey は開いているファイル。drawerRef と headingRef をプレビューの枠と見出しに付ける。
 */
export function useStackedPreviewFocus(openedKey: string | null) {
  const stacked = useMediaQuery(narrowerThan('md'))
  const drawerRef = useRef<HTMLElement>(null)
  const headingRef = useRef<HTMLHeadingElement>(null)
  // プレビューへ送る前にフォーカスがあった要素 (押した行)。「一覧へ戻る」で戻す先。
  const returnTargetRef = useRef<HTMLElement | null>(null)

  useEffect(() => {
    const drawer = drawerRef.current
    if (!openedKey || !stacked || !drawer) return
    const active = document.activeElement
    // ドロワーの前後のボタンで移ったときは、もうプレビューの中にいる。見出しへ移すと、続けて押せなくなる。
    if (active instanceof HTMLElement && drawer.contains(active)) return
    if (active instanceof HTMLElement && active !== document.body) {
      returnTargetRef.current = active
    }
    // jsdom には scrollIntoView が無いので、SecretNotice と同じく無ければ呼ばない。
    drawer.scrollIntoView?.({ block: 'start' })
    headingRef.current?.focus({ preventScroll: true })
  }, [openedKey, stacked])

  const returnToList = useCallback(() => {
    const returnTarget = returnTargetRef.current
    if (returnTarget?.isConnected) {
      returnTarget.scrollIntoView?.({ block: 'center' })
      returnTarget.focus({ preventScroll: true })
      return
    }
    // URL から直接開いたときや、ページを送って行が無くなったときは、一覧の先頭へ戻る。
    window.scrollTo({ top: 0 })
  }, [])

  return { stacked, drawerRef, headingRef, returnToList }
}
