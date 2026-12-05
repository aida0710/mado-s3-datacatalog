import { useCallback, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'

/** 変えたドックの高さ (スクロールする部分の高さの上限、px) を覚えるキー。次に開いたときも同じ高さにする。 */
export const BOTTOM_DOCK_HEIGHT_STORAGE_KEY = 'mado.ui.bottomDockHeight'
/** 高さの下限。再生の行と、区切りの見出し 1 つぶんが残る高さ。 */
export const BOTTOM_DOCK_MIN_HEIGHT_PX = 96
/** 高さの上限 (画面の高さに対する割合)。広げても一覧の上のほうが残る高さ。 */
export const BOTTOM_DOCK_MAX_HEIGHT_RATIO = 0.8
/** 上下の矢印キー 1 回で変える量。サイドバーの幅の境目 (DS の NAVIGATION_WIDTH.keyboardStep) と同じ。 */
export const BOTTOM_DOCK_KEYBOARD_STEP_PX = 16

/** 下限と、今の画面での上限のあいだに収めた高さ。 */
export function clampBottomDockHeight(height: number, viewportHeight: number): number {
  return Math.round(Math.min(viewportHeight * BOTTOM_DOCK_MAX_HEIGHT_RATIO, Math.max(BOTTOM_DOCK_MIN_HEIGHT_PX, height)))
}

function readStoredHeight(): number | null {
  try {
    const stored = Number(localStorage.getItem(BOTTOM_DOCK_HEIGHT_STORAGE_KEY))
    return Number.isFinite(stored) && stored > 0 ? stored : null
  } catch {
    // localStorage が使えない: 変えていないものとして、既定の高さで出す。
    return null
  }
}

function writeStoredHeight(height: number): void {
  try {
    localStorage.setItem(BOTTOM_DOCK_HEIGHT_STORAGE_KEY, String(height))
  } catch {
    // 保存できなくても、この画面の中では変えた高さのまま。
  }
}

interface BottomDockResize {
  /**
   * スクロールする部分の ref に渡す (callback ref)。今の高さを測り、変わるたびに measuredHeight と maxReachableHeight を
   * 更新する。中身は 1 つの要素にまとめて入れる (中身が増減したときに測り直せるよう、その要素の高さも見る)。
   */
  observeScrollElement: (element: HTMLDivElement | null) => void
  /** 変えた高さ。変えていなければ null (preview.css の既定の上限 60vh)。 */
  height: number | null
  /** スクロールする部分の今の高さ (読み上げの aria-valuenow)。 */
  measuredHeight: number
  /** 上へ広げて届く高さ (読み上げの aria-valuemax)。中身が上限より低ければ、中身の高さで止まる。 */
  maxReachableHeight: number
  dragging: boolean
  onPointerDown: (event: PointerEvent<HTMLElement>) => void
  onPointerMove: (event: PointerEvent<HTMLElement>) => void
  onPointerEnd: () => void
  onKeyDown: (event: KeyboardEvent<HTMLElement>) => void
}

/**
 * 画面下のドックの高さを、上端の境目のドラッグと上下の矢印キーで変える。変えた高さは localStorage に覚える。
 * 高さはスクロールする部分の上限にするので、中身がそれより少なければドックはその分だけ低い。
 */
export function useBottomDockResize(): BottomDockResize {
  const [height, setHeight] = useState<number | null>(readStoredHeight)
  const [measuredHeight, setMeasuredHeight] = useState(0)
  const [maxReachableHeight, setMaxReachableHeight] = useState(BOTTOM_DOCK_MIN_HEIGHT_PX)
  const [dragging, setDragging] = useState(false)
  const scrollElement = useRef<HTMLDivElement | null>(null)
  const dragStart = useRef<{ pointerY: number; height: number } | null>(null)
  const draggedHeight = useRef<number | null>(null)
  const observer = useRef<ResizeObserver | null>(null)

  const observeScrollElement = useCallback((element: HTMLDivElement | null) => {
    scrollElement.current = element
    observer.current?.disconnect()
    observer.current = null
    if (!element) return
    const measure = () => {
      setMeasuredHeight(element.offsetHeight)
      // 広げても中身の高さ (scrollHeight) より高くはならない。
      setMaxReachableHeight(clampBottomDockHeight(element.scrollHeight, window.innerHeight))
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    observer.current = new ResizeObserver(measure)
    observer.current.observe(element)
    // 上限まで広げている間は、中身が増減してもスクロールする部分の高さは変わらないので、中身の要素の高さも見る。
    for (const content of element.children) observer.current.observe(content)
  }, [])

  // ドラッグの間は高さだけを変え、保存は離したときに 1 回にする (動かすたびに書き込まない)。
  const resizeTo = (nextHeight: number): number => {
    const clamped = clampBottomDockHeight(nextHeight, window.innerHeight)
    setHeight(clamped)
    return clamped
  }

  return {
    observeScrollElement,
    height,
    measuredHeight,
    maxReachableHeight,
    dragging,
    onPointerDown: event => {
      if (event.button !== 0) return
      event.preventDefault()
      event.currentTarget.setPointerCapture?.(event.pointerId)
      dragStart.current = { pointerY: event.clientY, height: scrollElement.current?.offsetHeight ?? 0 }
      setDragging(true)
    },
    // 境目を上へ引くとドックが高くなる。
    onPointerMove: event => {
      const start = dragStart.current
      if (start) draggedHeight.current = resizeTo(start.height + start.pointerY - event.clientY)
    },
    onPointerEnd: () => {
      if (draggedHeight.current !== null) writeStoredHeight(draggedHeight.current)
      dragStart.current = null
      draggedHeight.current = null
      setDragging(false)
    },
    onKeyDown: event => {
      if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
      event.preventDefault()
      const current = scrollElement.current?.offsetHeight ?? measuredHeight
      writeStoredHeight(resizeTo(current + (event.key === 'ArrowUp' ? BOTTOM_DOCK_KEYBOARD_STEP_PX : -BOTTOM_DOCK_KEYBOARD_STEP_PX)))
    },
  }
}
