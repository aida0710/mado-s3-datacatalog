import { useCallback, useEffect, useRef, useState } from 'react'
import { narrowerThan } from '@mado/design-system/layout'
import { useMediaQuery } from '@mado/design-system/react'
import { findPreviewedRow } from './previewFocus'
import { useInertOutside } from './useInertOutside'

/**
 * 900px 未満では、プレビューを一覧の横に並べる幅が無いので、画面下からのシートとして一覧の上に重ねる
 * (sheet が true)。一覧はスクロールした位置のまま後ろに残る。
 *
 * シートを開いている間は、シートと後ろの幕 (layerRef を付けた要素の中) 以外に inert を付け、
 * フォーカスをシートの中に閉じ込める。開いたら見出しへフォーカスを移す (読み上げにも開いたことが伝わる)。
 * 閉じるときは focusPreviewedRowAfterClose を呼んでから閉じると、閉じたあとに開いていたファイルの行へ
 * フォーカスを戻す。閉じる前は一覧が inert で、行へフォーカスを移せないため。
 *
 * fullscreen はシートを画面いっぱいに広げているか。広く見たいときだけ広げる物なので、閉じたら元の高さへ
 * 戻す (次に開くときは、後ろに一覧が見える高さから始める)。前後のファイルへ移る間は広げたままにする。
 *
 * openedKey は開いているファイル。drawerRef と headingRef をシート (ドロワー) と見出しに付ける。
 */
export function usePreviewSheet(openedKey: string | null) {
  const sheet = useMediaQuery(narrowerThan('md'))
  const sheetOpen = sheet && openedKey != null
  const layerRef = useRef<HTMLDivElement>(null)
  const drawerRef = useRef<HTMLElement>(null)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const returnTargetRef = useRef<HTMLElement | null>(null)
  const [fullscreen, setFullscreen] = useState(false)
  const toggleFullscreen = useCallback(() => setFullscreen((current) => !current), [])

  // inert の付け外しは、下のフォーカスの移動より先に宣言する。閉じたときの後始末も宣言の順に走るので、
  // inert を外してから行へフォーカスを戻せる。
  useInertOutside(layerRef, sheetOpen)

  useEffect(() => {
    if (!sheetOpen) return
    // シートの前後のボタンで移ったときなどは、もうシートの中にいる。
    if (!drawerRef.current?.contains(document.activeElement)) headingRef.current?.focus({ preventScroll: true })
    return () => {
      setFullscreen(false)
      returnTargetRef.current?.focus()
      returnTargetRef.current = null
    }
  }, [sheetOpen])

  const focusPreviewedRowAfterClose = useCallback(() => {
    returnTargetRef.current = findPreviewedRow()
  }, [])

  return { sheet, fullscreen, toggleFullscreen, layerRef, drawerRef, headingRef, focusPreviewedRowAfterClose }
}
