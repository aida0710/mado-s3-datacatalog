/**
 * element の高さを <html> の CSS 変数 (variableName) に書き、高さが変わるたびに書き直す。callback ref から呼び、
 * 返す関数 (ref のクリーンアップ) で見張りをやめて変数も消す。ほかの部品の寸法を、この要素の高さに合わせるため
 * (画面に貼り付くドロワーをドックの分だけ低くする、など)。
 */
export function publishElementHeight(element: HTMLElement, variableName: string): () => void {
  const root = document.documentElement
  const update = () => root.style.setProperty(variableName, `${element.offsetHeight}px`)
  update()
  const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update)
  observer?.observe(element)
  return () => {
    observer?.disconnect()
    root.style.removeProperty(variableName)
  }
}
