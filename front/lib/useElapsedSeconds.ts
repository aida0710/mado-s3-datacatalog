import { useEffect, useState } from 'react'

// 秒単位で出すので、1 秒ごとに数え直せば足りる。
const ELAPSED_TICK_MS = 1000

/**
 * running が true になってからの経過秒 (整数)。数秒以上かかる処理の「まだ動いている」ことを
 * 見せるのに使う。running が false の間は数えない。数え直しは呼び出し側の再マウントに任せる。
 */
export function useElapsedSeconds(running: boolean): number {
  const [elapsedSeconds, setElapsedSeconds] = useState(0)
  useEffect(() => {
    if (!running) return
    const startedAt = Date.now()
    const timer = setInterval(() => {
      setElapsedSeconds(Math.floor((Date.now() - startedAt) / 1000))
    }, ELAPSED_TICK_MS)
    return () => clearInterval(timer)
  }, [running])
  return elapsedSeconds
}
