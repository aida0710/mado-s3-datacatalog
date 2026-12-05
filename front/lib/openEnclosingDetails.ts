/**
 * 要素を囲む閉じた <details> をすべて開く。閉じた details の中の欄は描かれていないのでフォーカスできない。
 * 入力の誤りの欄へ移る前に呼ぶ。開いた節は利用者が閉じるまで開いたまま。
 */
export function openEnclosingDetails(element: HTMLElement) {
  for (let details = element.closest('details'); details; details = details.parentElement?.closest('details') ?? null) {
    details.open = true
  }
}
