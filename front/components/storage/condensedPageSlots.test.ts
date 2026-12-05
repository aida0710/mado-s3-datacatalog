import { describe, expect, it } from 'vitest'
import { condensedPageSlots } from './condensedPageSlots'

// 画面の番号は 1 始まりなので、読みやすいよう 1 始まりに直して比べる。
function shownNumbers(options: { current: number; count: number; neighbors: number }): string {
  return condensedPageSlots(options).map(slot => (slot === 'gap' ? '…' : String(slot + 1))).join(' ')
}

describe('condensedPageSlots', () => {
  it('13 ページ訪問して 7 ページ目にいると、先頭・前後・最後だけを出し、あいだを … にする', () => {
    expect(shownNumbers({ current: 6, count: 13, neighbors: 1 })).toBe('1 … 6 7 8 … 13')
  })

  it('前後を省く幅 (neighbors 0) では、先頭・今・最後だけを出す', () => {
    expect(shownNumbers({ current: 6, count: 13, neighbors: 0 })).toBe('1 … 7 … 13')
  })

  it('1 ページだけ飛ぶ所は … でなく番号を出す', () => {
    expect(shownNumbers({ current: 3, count: 6, neighbors: 1 })).toBe('1 2 3 4 5 6')
    expect(shownNumbers({ current: 2, count: 5, neighbors: 0 })).toBe('1 2 3 4 5')
  })

  it('先頭や最後にいるときは、はみ出す前後を出さない', () => {
    expect(shownNumbers({ current: 0, count: 13, neighbors: 1 })).toBe('1 2 … 13')
    expect(shownNumbers({ current: 12, count: 13, neighbors: 1 })).toBe('1 … 12 13')
  })

  it('1 ページしか訪問していなければ、その 1 つだけを出す', () => {
    expect(shownNumbers({ current: 0, count: 1, neighbors: 1 })).toBe('1')
  })

  it('neighbors が 2 なら、前後 2 ページずつを出す', () => {
    expect(shownNumbers({ current: 9, count: 20, neighbors: 2 })).toBe('1 … 8 9 10 11 12 … 20')
  })
})
