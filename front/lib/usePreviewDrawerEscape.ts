import { useEffect, type RefObject } from 'react'
import { isInPreviewList } from './previewFocus'

// 入力欄の Escape は入力の取り消し (検索欄を空にするなど) に使われるので、プレビューを閉じない。
const TEXT_FIELD_SELECTOR = 'input, textarea, select, [contenteditable]:not([contenteditable="false"])'

interface Options {
  open: boolean
  drawerRef: RefObject<HTMLElement | null>
  /** fromList は、プレビューを操る一覧 (表) の中で押したか。 */
  onEscape: (options: { fromList: boolean }) => void
}

/**
 * プレビューを開いている間、Escape で閉じる。受けるのは、ドロワーの中、一覧の中、どこにもフォーカスが
 * 無いとき (本文の文字を押したあとなど) に押した Escape だけ。ほかの部品が自分の Escape で閉じるのを
 * 妨げないよう、既定の動作を止められた Escape (行のメニュー)、ダイアログの中と入力欄の Escape は受けない。
 */
export function usePreviewDrawerEscape({ open, drawerRef, onEscape }: Options): void {
  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      const target = event.target
      if (!(target instanceof Element) || target.closest('dialog') || target.matches(TEXT_FIELD_SELECTOR)) return
      const fromList = isInPreviewList(target)
      const fromDrawer = drawerRef.current?.contains(target) ?? false
      if (!fromList && !fromDrawer && target !== document.body) return
      onEscape({ fromList })
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [open, drawerRef, onEscape])
}
