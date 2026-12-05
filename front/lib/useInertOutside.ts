import { useEffect, type RefObject } from 'react'

/**
 * active の間、container の外にある画面の要素 (container の祖先それぞれの、ほかの子) に inert を付ける。
 * inert の要素は押せず、Tab でも移れず、読み上げにも出ないので、操作できるのは container の中だけになる
 * (モーダルの <dialog> と同じ閉じ込め方)。開いている間に足された要素 (画面下のドックなど) にも付ける。
 * 外すときは、自分が付けたものだけを外す (元から inert の要素はそのまま)。
 */
export function useInertOutside(containerRef: RefObject<HTMLElement | null>, active: boolean): void {
  useEffect(() => {
    const container = containerRef.current
    if (!active || !container) return
    const marked: Element[] = []
    const markInert = (element: Element) => {
      if (element.hasAttribute('inert') || element.contains(container)) return
      element.setAttribute('inert', '')
      marked.push(element)
    }
    const observer = new MutationObserver(records => {
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (node instanceof Element) markInert(node)
        }
      }
    })
    for (let child: Element = container; child !== document.body && child.parentElement; child = child.parentElement) {
      for (const sibling of child.parentElement.children) markInert(sibling)
      observer.observe(child.parentElement, { childList: true })
    }
    return () => {
      observer.disconnect()
      for (const element of marked) element.removeAttribute('inert')
    }
  }, [containerRef, active])
}
