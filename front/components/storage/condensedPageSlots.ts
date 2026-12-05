/** ページャに並べる 1 つの枠。ページの番号 (0 始まり) か、番号を省いた所の「…」('gap')。 */
export type PageSlot = number | 'gap'

/**
 * 表の下のページャ (Pager) に並べるページの番号。訪問したページが増えても 1 行に収まるよう、
 * 先頭・今のページとその前後 neighbors ページ・訪問済みの最後だけを出し、あいだを 'gap' (…) にする。
 * 1 ページだけ飛ぶ所は「…」より番号のほうが短いので、番号を出す。
 *
 * current は今のページ、count は訪問したページの数 (どちらもページャの history の位置)。
 */
export function condensedPageSlots({ current, count, neighbors }: { current: number; count: number; neighbors: number }): PageSlot[] {
  const shown = new Set([0, count - 1])
  for (let index = current - neighbors; index <= current + neighbors; index++) shown.add(index)
  const pages = [...shown].filter(index => index >= 0 && index < count).sort((a, b) => a - b)
  const slots: PageSlot[] = []
  let previous: number | null = null
  for (const page of pages) {
    if (previous !== null && page - previous === 2) slots.push(previous + 1)
    else if (previous !== null && page - previous > 2) slots.push('gap')
    slots.push(page)
    previous = page
  }
  return slots
}
