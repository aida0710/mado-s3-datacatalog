import { useCallback, useState } from 'react'

/**
 * 子の部品から知らされた、今開いている場所についての値。場所 (locationKey) ごとに持ち、別の場所へ移ったら捨てる。
 * 残すと、元の場所へ戻ったときに取り直さず古い値を使い、移った先では前の場所の値で誤って出し分ける。
 * 値はまだ知らされていなければ null。
 */
export function useLocationScopedReport<T>(locationKey: string): [T | null, (next: T) => void] {
  const [reported, setReported] = useState<{ locationKey: string; value: T } | null>(null)
  if (reported && reported.locationKey !== locationKey) setReported(null)
  const value = reported?.locationKey === locationKey ? reported.value : null
  const report = useCallback((next: T) => setReported({ locationKey, value: next }), [locationKey])
  return [value, report]
}
