import { useEffect, useState } from 'react'

/** 相対時刻 (「2時間前」) を描き直す間隔。表示の最小の単位が分なので、それより細かく描いても変わらない。 */
const MINUTE_MS = 60_000

/**
 * 1 分ごとに描き直させる。相対時刻と経過時間の色は、時間が経つと嘘になるので、
 * タブを開いたままにしても表示を追従させる。時刻は描く側が描くたびに new Date() で取る
 * (ここで覚えた時刻を使うと、取得したばかりの時刻が「未来」に見えることがある)。
 */
export function useMinuteTick(): void {
  const [, setTick] = useState(0)
  useEffect(() => {
    const id = window.setInterval(() => setTick(t => t + 1), MINUTE_MS)
    return () => window.clearInterval(id)
  }, [])
}
