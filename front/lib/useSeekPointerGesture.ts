import { useRef, type PointerEvent } from 'react'

// 指の揺れや縦のスクロールの始まりでシークしないための遊び。ブラウザがスクロールと決めるまでの
// 動きと同じくらいの距離にする。
const TOUCH_SLOP_PX = 10

interface TouchGesture {
  startX: number
  startY: number
  /** 横に引いた (シーク) か、縦に動かした (ページのスクロール) か。遊びを超えるまでは決めない。 */
  direction: 'undecided' | 'horizontal' | 'vertical'
}

interface ActivePointer {
  /** 指で触れたときだけ持つ。マウスとペンは押した時点でシークする。 */
  touch: TouchGesture | null
}

/** 再生位置の比を 0〜1 に収める。面の外まで引いたときや、キーで端を越えたときに使う。 */
export const clampSeekRatio = (ratio: number): number => Math.min(1, Math.max(0, ratio))

/**
 * 面を押して・引いてシークする操作。マウスは押した位置へすぐ動かし、引くと追う。指は縦のスクロールと
 * 区別するため、横に引いたときと、軽く叩いて離したときだけ動かす。onSeek には面の幅に対する比 (0〜1) を渡す。
 */
export function useSeekPointerGesture(onSeek: ((ratio: number) => void) | undefined) {
  const activeRef = useRef<ActivePointer | null>(null)

  const seekToPointer = (e: PointerEvent<HTMLElement>): void => {
    const rect = e.currentTarget.getBoundingClientRect()
    if (!onSeek || rect.width === 0) return
    onSeek(clampSeekRatio((e.clientX - rect.left) / rect.width))
  }
  const endGesture = (e: PointerEvent<HTMLElement>): void => {
    activeRef.current = null
    e.currentTarget.releasePointerCapture?.(e.pointerId)
  }

  const onPointerDown = (e: PointerEvent<HTMLElement>): void => {
    if (e.button !== 0) return
    // 面の外へ指やマウスが出ても、離すまで同じ面で位置を追う。
    e.currentTarget.setPointerCapture?.(e.pointerId)
    if (e.pointerType === 'touch') {
      activeRef.current = { touch: { startX: e.clientX, startY: e.clientY, direction: 'undecided' } }
      return
    }
    activeRef.current = { touch: null }
    seekToPointer(e)
  }
  const onPointerMove = (e: PointerEvent<HTMLElement>): void => {
    const touch = activeRef.current?.touch
    if (activeRef.current == null) return
    if (touch && touch.direction === 'undecided') {
      const movedX = Math.abs(e.clientX - touch.startX)
      const movedY = Math.abs(e.clientY - touch.startY)
      if (Math.max(movedX, movedY) < TOUCH_SLOP_PX) return
      touch.direction = movedX > movedY ? 'horizontal' : 'vertical'
    }
    if (touch?.direction === 'vertical') return
    seekToPointer(e)
  }
  const onPointerUp = (e: PointerEvent<HTMLElement>): void => {
    // 指で軽く叩いた (遊びを超えて動かしていない) ときは、離した位置へ動かす。
    if (activeRef.current?.touch?.direction === 'undecided') seekToPointer(e)
    endGesture(e)
  }

  return { onPointerDown, onPointerMove, onPointerUp, onPointerCancel: endGesture }
}
