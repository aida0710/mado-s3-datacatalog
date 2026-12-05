import { useCallback, useLayoutEffect, useRef, useState } from 'react'

interface CompactLayout<T extends HTMLElement> {
  /** 幅を測る要素の ref に渡す (callback ref)。 */
  ref: (element: T | null) => void
  /** 要素の幅が、詰めない形に要る幅に足りないか。 */
  compact: boolean
}

/**
 * 要素の幅が足りない間だけ詰めた形にする。画面の幅ではなく要素そのものの幅で決める。プレビューのドロワーや
 * ピンのカードの中では、画面が広くても置き場所が狭いため。
 *
 * 詰めない形を描いている間に measureRequiredWidth で「詰めない形に要る幅」を測って覚え、要素の幅がそれより
 * 狭ければ詰める。詰めている間は詰めない形を測れないので、詰める前に測った幅と比べ、足りるようになったら戻す。
 * 幅を測れない間 (0。jsdom や隠れている要素) は詰めない形にする。
 * measureRequiredWidth は描画のたびに作り直さない関数 (モジュールの関数など) を渡す。
 */
export function useCompactLayout<T extends HTMLElement>(measureRequiredWidth: (element: T) => number): CompactLayout<T> {
  const [compact, setCompact] = useState(false)
  // ResizeObserver の知らせは描画と別の時に来るので、いま画面に出ている形を ref でも持つ。
  const shownCompact = useRef(false)
  const requiredWidth = useRef(0)
  const observer = useRef<ResizeObserver | null>(null)

  useLayoutEffect(() => {
    shownCompact.current = compact
  }, [compact])

  const ref = useCallback((element: T | null) => {
    observer.current?.disconnect()
    observer.current = null
    if (!element) return
    const update = () => {
      if (!shownCompact.current) requiredWidth.current = measureRequiredWidth(element)
      const width = element.clientWidth
      setCompact(width > 0 && width < requiredWidth.current)
    }
    // 描く前に一度測る。測るのを ResizeObserver に任せると、狭い所で詰めない形が一瞬出る。
    update()
    if (typeof ResizeObserver === 'undefined') return
    observer.current = new ResizeObserver(update)
    observer.current.observe(element)
    // 要素の幅は変わらずに中身の幅だけが変わったとき (表示言語の切り替え、ボタンの増減) も測り直す。
    for (const child of element.children) observer.current.observe(child)
  }, [measureRequiredWidth])

  return { ref, compact }
}
