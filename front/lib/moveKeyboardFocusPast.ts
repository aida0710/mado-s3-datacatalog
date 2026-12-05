// Tab で止まりうる要素。tabIndex と状態はあとで1つずつ確かめる。
const FOCUSABLE_SELECTOR = 'a[href], button, input, select, textarea, summary, [tabindex]'

function isTabStop(element: HTMLElement): boolean {
  if (element.tabIndex < 0 || element.matches(':disabled') || element.closest('[hidden], [inert]')) return false
  // jsdom には checkVisibility が無い。テストでは描いた要素をすべて見えているとみなす。
  return element.checkVisibility?.() ?? true
}

/**
 * removed を画面から外す直前に、その中のボタンの click で呼ぶ。キーボードで押したときは、すぐ後ろ (無ければ
 * すぐ前) の Tab の止まり先へフォーカスを移す。移さないとフォーカスが body に落ち、次の Tab がページの先頭からになる。
 *
 * マウスやタップで押したときは移さない。タッチ画面で入力欄へ移すと、画面のキーボードが出てしまうため。
 * Enter・Space で押したボタンの click は detail が 0 になる (マウスやタップでは押した回数)。
 * 探すのは開いているダイアログの中だけ (ダイアログの外はモーダルの間は操作できない)。
 */
export function moveKeyboardFocusPast(removed: Element, click: { detail: number }): void {
  if (click.detail !== 0 || !removed.contains(document.activeElement)) return
  const scope = removed.closest('dialog') ?? document
  const tabStops = [...scope.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)]
    .filter(element => !removed.contains(element) && isTabStop(element))
  const isAfterRemoved = (element: HTMLElement) => Boolean(removed.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING)
  const target = tabStops.find(isAfterRemoved) ?? tabStops.findLast(element => !isAfterRemoved(element))
  target?.focus()
}
