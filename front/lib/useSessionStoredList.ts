import { useEffect, useState, type Dispatch, type SetStateAction } from 'react'
import { z } from 'zod'

// sessionStorage に置くのは、同じタブの再読み込みや URL の開き直しでは戻したいが、ほかのタブへは
// 持ち越さないため (タブごとに並べた組み合わせが混ざらない)。プライベートブラウズなどで使えない
// ときは、ページを開いている間だけ保つ。
function readSessionStorage(storageKey: string): string | null {
  try {
    return sessionStorage.getItem(storageKey)
  } catch {
    return null
  }
}

function writeSessionStorage(storageKey: string, value: string | null): void {
  try {
    if (value == null) sessionStorage.removeItem(storageKey)
    else sessionStorage.setItem(storageKey, value)
  } catch {
    /* ページを閉じるまでは、画面の中の一覧がそのまま効く。 */
  }
}

function readStoredList<Item>(storageKey: string | null, itemSchema: z.ZodType<Item>): Item[] {
  if (storageKey == null) return []
  const stored = readSessionStorage(storageKey)
  if (stored == null) return []
  try {
    const parsed = z.array(itemSchema).safeParse(JSON.parse(stored))
    // 形が合わない (古い版が書いた・壊れた) ものは戻さずに捨てる。次の書き込みで上書きされる。
    return parsed.success ? parsed.data : []
  } catch {
    return []
  }
}

/**
 * 再読み込みしても残す一覧。読み込み時に sessionStorage から戻し、変わるたびに書く。
 * storageKey が null の間 (ログインしていない) は保存しない。空になったら保存も消す。
 */
export function useSessionStoredList<Item>({ storageKey, itemSchema }: {
  storageKey: string | null
  itemSchema: z.ZodType<Item>
}): [Item[], Dispatch<SetStateAction<Item[]>>] {
  const [items, setItems] = useState<Item[]>(() => readStoredList(storageKey, itemSchema))
  useEffect(() => {
    if (storageKey == null) return
    writeSessionStorage(storageKey, items.length > 0 ? JSON.stringify(items) : null)
  }, [storageKey, items])
  return [items, setItems]
}
