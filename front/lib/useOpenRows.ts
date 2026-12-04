import { useCallback, useState } from 'react'

/** 表で開いている行の key の集合と、その開け閉め。 */
export function useOpenRows<K>() {
  const [open, setOpen] = useState<ReadonlySet<K>>(() => new Set())
  const toggle = useCallback((key: K) => setOpen(current => {
    const next = new Set(current)
    if (!next.delete(key)) next.add(key)
    return next
  }), [])
  return [open, toggle] as const
}
