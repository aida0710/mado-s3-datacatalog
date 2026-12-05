import { useEffect, useRef, type FocusEvent, type KeyboardEvent, type MouseEvent, type RefObject } from 'react'
import { isListNavigationKey, moveActiveIndex } from '@mado/design-system/list-navigation'

/** キーボードで開いたときにフォーカスする項目。 */
type ItemToFocus = 'first' | 'last'

const MENU_ITEM_SELECTOR = '[role="menuitem"], [role="menuitemradio"]'

// 項目は開くたびに描き直され、接続の一覧のように後から読み込むものもあるので、使うときに DOM から引く。
function menuItemsIn(root: HTMLElement | null): HTMLElement[] {
  return [...(root?.querySelectorAll<HTMLElement>(MENU_ITEM_SELECTOR) ?? [])]
}

function focusMenuItem(root: HTMLElement | null, item: ItemToFocus): void {
  const items = menuItemsIn(root)
  items[item === 'first' ? 0 : items.length - 1]?.focus()
}

interface MenuButtonOptions {
  /** トリガーとメニューを囲む要素。この外を押したら閉じ、この中の項目を ↑↓ で移る。 */
  rootRef: RefObject<HTMLElement | null>
  /** メニューを開くボタン。メニューの置き場所を決める hook にも渡せるよう、呼び出し側で作る。 */
  triggerRef: RefObject<HTMLButtonElement | null>
  isOpen: boolean
  onOpen: () => void
  /** 閉じる。開いている間は document の受け手が持つので、描き直しのたびに変わらない関数を渡す (useCallback)。 */
  onClose: () => void
  /** 項目にフォーカスを移せる状態か。置き場所が決まるまで (不可視の間)、項目を読み込むまでは false。 */
  isReady: boolean
}

/**
 * ボタンで開くメニュー (行の操作のメニュー、接続の切り替え) のキーボードの操作。上部バーのユーザーメニュー
 * (デザインシステムの UserMenu) と揃える。Enter・Space・↓ で最初の項目 (↑ で最後の項目) を選んで開き、
 * ↑↓ Home End で項目を移り、Escape でトリガーへ戻り、Tab で閉じて次へ進む。外側を押しても閉じる。
 *
 * 項目は role="menuitem" か "menuitemradio" にし、tabIndex={-1} で Tab の止まり先から外す
 * (Tab はメニューを閉じて先へ進む)。rootRef の要素の onBlur に closeWhenFocusLeaves を渡す。
 */
export function useMenuButton({ rootRef, triggerRef, isOpen, onOpen, onClose, isReady }: MenuButtonOptions) {
  const itemToFocusOnOpen = useRef<ItemToFocus | null>(null)

  // キーボードで開いたときは、項目にフォーカスを移せるようになってから移す。移す前に閉じたら忘れる
  // (接続の一覧を読み込む間に Escape で閉じ、次にマウスで開いたときに項目へ飛ばないように)。
  useEffect(() => {
    if (!isOpen) {
      itemToFocusOnOpen.current = null
      return
    }
    if (!isReady || itemToFocusOnOpen.current === null) return
    focusMenuItem(rootRef.current, itemToFocusOnOpen.current)
    itemToFocusOnOpen.current = null
  }, [isOpen, isReady, rootRef])

  useEffect(() => {
    if (!isOpen) return
    const closeOutside = (event: globalThis.MouseEvent) => {
      // メニューも rootRef の中にあるので、その内側なら閉じない。
      if (rootRef.current?.contains(event.target as Node)) return
      onClose()
    }
    const closeByKey = (event: globalThis.KeyboardEvent) => {
      const focusIsInside = rootRef.current?.contains(document.activeElement) ?? false
      if (event.key === 'Tab') {
        // Tab・Shift+Tab は閉じて、トリガーの次 (前) へ進める。既定の動作は止めず、先にトリガーへ戻して
        // そこから進ませる。フォーカスが外れたこと (blur) だけで閉じると、後ろに止まり先が無い画面では
        // フォーカスが文書の外へ出て relatedTarget が空になり、メニューが開いたまま残る。
        if (!focusIsInside) return
        triggerRef.current?.focus()
        onClose()
        return
      }
      if (event.key !== 'Escape') return
      // メニューだけを閉じる。囲むモーダルの <dialog> (tar の中身) や、document で Escape を待つ
      // プレビューのドロワーが同じ Escape で閉じないよう、キャプチャで先に受けて既定の動作を止める。
      // 項目の中で閉じると項目と一緒にフォーカスが消えるので、トリガーへ戻す。
      event.preventDefault()
      if (focusIsInside) triggerRef.current?.focus()
      onClose()
    }
    document.addEventListener('mousedown', closeOutside)
    document.addEventListener('keydown', closeByKey, true)
    return () => {
      document.removeEventListener('mousedown', closeOutside)
      document.removeEventListener('keydown', closeByKey, true)
    }
  }, [isOpen, onClose, rootRef, triggerRef])

  // 開いていて項目を描き終えていればすぐ移し、そうでなければ開いて (描き終えてから) 移す。
  const openAndFocus = (item: ItemToFocus) => {
    if (isOpen && isReady) {
      focusMenuItem(rootRef.current, item)
      return
    }
    itemToFocusOnOpen.current = item
    if (!isOpen) onOpen()
  }

  /** 閉じてトリガーへフォーカスを戻す。項目を選んだあとに使う (項目は閉じると消え、フォーカスを見失うので)。 */
  const closeToTrigger = () => {
    triggerRef.current?.focus()
    onClose()
  }

  const onTriggerClick = (event: MouseEvent<HTMLButtonElement>) => {
    // Enter・Space で押したクリックは detail が 0。
    if (event.detail === 0 && !isOpen) openAndFocus('first')
    else if (isOpen) onClose()
    else onOpen()
  }

  const onTriggerKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    event.preventDefault()
    openAndFocus(event.key === 'ArrowDown' ? 'first' : 'last')
  }

  const onMenuKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (!isListNavigationKey(event.key)) return
    event.preventDefault()
    const items = menuItemsIn(rootRef.current)
    const current = items.findIndex(item => item === document.activeElement)
    items[moveActiveIndex({ current, key: event.key, count: items.length })]?.focus()
  }

  const closeWhenFocusLeaves = (event: FocusEvent<HTMLElement>) => {
    const next = event.relatedTarget
    if (isOpen && next && !event.currentTarget.contains(next)) onClose()
  }

  return { closeToTrigger, onTriggerClick, onTriggerKeyDown, onMenuKeyDown, closeWhenFocusLeaves }
}
