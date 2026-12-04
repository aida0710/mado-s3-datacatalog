import { useRef, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { formatPlaybackTime } from '../lib/playbackTime'

// ← → で動かす幅。音声・動画のプレイヤーで広く使われている 5 秒にそろえる。
const KEYBOARD_STEP_SEC = 5
// 長さが分からないときの ← → の幅 (全体に対する比)。5 秒に当たる幅が決められないので、20 回で端から端まで。
const KEYBOARD_STEP_RATIO_WITHOUT_DURATION = 0.05

interface Props {
  /** 0〜1 の再生位置。位置の線を引き、キー操作の起点にする。 */
  progress: number
  /** 全体の長さ (秒)。← → の 5 秒の刻みと、読み上げる時刻に使う。分からなければ null。 */
  durationSec: number | null
  /** 押した・引いた・キーで選んだ位置 (0〜1) へ動かす。無ければ見るだけの面になる。 */
  onSeek?: (ratio: number) => void
  label: string
  className?: string
  children: ReactNode
}

const clampRatio = (ratio: number): number => Math.min(1, Math.max(0, ratio))

/**
 * 再生位置を動かす面。中に置いた波形やスペクトログラムの全体を、押して・引いてシークでき、
 * 再生位置の線を面の全高に 1 本だけ引く。キーボードでは ← → で 5 秒、Home / End で先頭と末尾。
 * 同期プレイヤーのトラックとプレビューの時間軸で同じものを使う。
 */
export function SeekSurface({ progress, durationSec, onSeek, label, className, children }: Props) {
  const draggingRef = useRef(false)
  const classes = className ? `seek-surface ${className}` : 'seek-surface'
  const playhead = progress > 0 && (
    <span className="seek-playhead" style={{ left: `${clampRatio(progress) * 100}%` }} aria-hidden="true" />
  )
  if (!onSeek) {
    return <div className={classes}>{children}{playhead}</div>
  }

  const seekToPointer = (e: PointerEvent<HTMLDivElement>): void => {
    const rect = e.currentTarget.getBoundingClientRect()
    if (rect.width === 0) return
    onSeek(clampRatio((e.clientX - rect.left) / rect.width))
  }
  const onPointerDown = (e: PointerEvent<HTMLDivElement>): void => {
    if (e.button !== 0) return
    draggingRef.current = true
    // 面の外へ指やマウスが出ても、離すまで同じ面で位置を追う。
    e.currentTarget.setPointerCapture?.(e.pointerId)
    seekToPointer(e)
  }
  const endDrag = (e: PointerEvent<HTMLDivElement>): void => {
    draggingRef.current = false
    e.currentTarget.releasePointerCapture?.(e.pointerId)
  }
  const hasDuration = durationSec != null && durationSec > 0
  const stepRatio = hasDuration ? KEYBOARD_STEP_SEC / durationSec : KEYBOARD_STEP_RATIO_WITHOUT_DURATION
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>): void => {
    const target = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? progress + stepRatio
      : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? progress - stepRatio
      : e.key === 'Home' ? 0
      : e.key === 'End' ? 1
      : null
    if (target == null) return
    e.preventDefault()
    onSeek(clampRatio(target))
  }

  return (
    <div
      className={classes}
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={hasDuration ? Math.round(durationSec) : 100}
      aria-valuenow={Math.round(progress * (hasDuration ? durationSec : 100))}
      aria-valuetext={hasDuration
        ? `${formatPlaybackTime(progress * durationSec)} / ${formatPlaybackTime(durationSec)}`
        : undefined}
      onPointerDown={onPointerDown}
      onPointerMove={e => { if (draggingRef.current) seekToPointer(e) }}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onKeyDown={onKeyDown}
    >
      {children}
      {playhead}
    </div>
  )
}
