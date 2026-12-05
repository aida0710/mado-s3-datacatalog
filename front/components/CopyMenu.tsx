import {
  memo, useEffect, useLayoutEffect, useRef, useState,
  type CSSProperties, type FocusEvent, type KeyboardEvent, type MouseEvent, type ReactNode,
} from 'react'
import { Check, Ellipsis, X } from 'lucide-react'
import { isListNavigationKey, moveActiveIndex } from '@mado/design-system/list-navigation'
import { DROPDOWN_VIEWPORT_MARGIN } from '@mado/design-system/popover'
import { useAnchoredPopover } from '@mado/design-system/react'
import { copyText } from '@mado/design-system/clipboard'
import { COPY_FEEDBACK_MS } from '../lib/useCopyFeedback'
import { useLocale } from '../i18n/useLocale'
import { translate } from '../i18n/translate'

export type MenuItem =
  | {
      kind: 'copy'; label: string; value: string
      /** メニューに見せる値。省略すると value をそのまま見せる (URL は urlCopyItem で読める形にする)。 */
      display?: string
    }
  | { kind: 'download'; label: string; href: string; filename: string }
  | { kind: 'action'; label: string; onSelect: () => void }

// メニューの幅の下限と上限。中身 (コピーする URL など) に合わせてこの間で広げ、狭い画面では画面に合わせて縮める。
const MENU_MIN_WIDTH = 280
const MENU_MAX_WIDTH = 480
// メニューの高さは画面に収まる範囲で中身に任せる (項目は数個なので上限を設けない)。
const MENU_MAX_HEIGHT = Number.POSITIVE_INFINITY
// 結果の吹き出しをトリガーから離す距離。
const FEEDBACK_GAP = 6

interface Props {
  items: MenuItem[]
  /** トリガーの中身。既定は ⋯ のアイコン。 */
  trigger?: ReactNode
  ariaLabel?: string
  /** トリガーの tabIndex。行を ↑↓ で移る一覧では、今の行のメニューだけを Tab の止まり先にする。 */
  tabIndex?: number
}

interface Feedback {
  text: string
  ok: boolean
  style: CSSProperties
}

// 親の行 (<tr role="button">) の Enter / Space は行の操作 (プレビュー) を、↑↓ Home End は行の移動を
// 起こすので、メニューの中で押したキーは行へ伝えない。Escape は止めない (document で閉じる)。
const stopRowKeys = (e: KeyboardEvent) => {
  if (e.key === 'Enter' || e.key === ' ' || isListNavigationKey(e.key)) e.stopPropagation()
}

// 行や見出しの操作メニュー。アイコンのボタン (.icon-button) で開き、項目を選んで実行する。
// クリック外 / Escape で閉じる。コピーの結果はトリガーの上に小さな吹き出しで出す。
//
// キーボードの操作は上部バーのユーザーメニュー (デザインシステムの UserMenu) と揃える。Enter・Space・↓ で
// 最初の項目 (↑ で最後の項目) を選んで開き、↑↓ Home End で項目を移り、Escape でトリガーへ戻り、
// Tab で閉じて次へ進む。項目を選んだあともトリガーへ戻す (項目は閉じると消え、フォーカスを見失うので)。
//
// メニューと吹き出しは popover 属性でトップレイヤーに出し、position:fixed で置く (共通の部品の
// .popover.menu.anchored-popover)。行を内包する overflow:auto なラッパー (表の .table-scroll、
// ドロワーの本文) やドックの重なり順に隠れないように。DOM の上ではこの部品の中に置くので、
// モーダルのダイアログ (tar の中身) の中から開いても、ダイアログの外として操作できなくならない。
//
// memo でラップ: 一覧の各行は items を useMemo で安定化して渡すので、親の再レンダ時
// (loading フラグ更新等) に各 CopyMenu を再描画しなくて済む。
export const CopyMenu = memo(function CopyMenu({
  items, trigger, ariaLabel = translate('copyMenu.actions'), tabIndex,
}: Props) {
  useLocale()
  const [open, setOpen] = useState(false)
  const [feedback, setFeedback] = useState<Feedback | null>(null)
  const root = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const itemRefs = useRef<Array<HTMLElement | null>>([])
  // キーボードで開いたとき、置き場所が決まってからフォーカスする項目の番号。
  const itemToFocusOnOpen = useRef<number | null>(null)
  const feedbackRef = useRef<HTMLSpanElement>(null)
  const feedbackTimer = useRef<number | null>(null)
  // 横はトリガーの右端にそろえ、縦は下に余地が無ければ上向きに開く。開いている間はスクロールと
  // 画面のサイズ変更に合わせて置き直す。置き場所が決まるまで (undefined) は不可視で描いてチラつきを防ぐ。
  const menuStyle = useAnchoredPopover({
    isOpen: open, anchorRef: triggerRef, popoverRef: menuRef,
    minWidth: MENU_MIN_WIDTH, maxWidth: MENU_MAX_WIDTH, maxHeight: MENU_MAX_HEIGHT, alignment: 'end',
  })

  // 置き場所が決まるまでのメニューは visibility: hidden で、フォーカスを受けられない。決まってから移す。
  useEffect(() => {
    if (!menuStyle || itemToFocusOnOpen.current === null) return
    itemRefs.current[itemToFocusOnOpen.current]?.focus()
    itemToFocusOnOpen.current = null
  }, [menuStyle])

  useEffect(() => {
    if (!open) return
    const onDoc = (e: globalThis.MouseEvent) => {
      // メニューも root の中にあるので、root の内側なら閉じない。
      if (root.current?.contains(e.target as Node)) return
      setOpen(false)
    }
    const onKey = (e: globalThis.KeyboardEvent) => {
      const focusIsInside = root.current?.contains(document.activeElement) ?? false
      if (e.key === 'Tab') {
        // Tab・Shift+Tab は閉じて、トリガーの次 (前) へ進める。既定の動作は止めず、先にトリガーへ戻して
        // そこから進ませる。フォーカスが外れたこと (blur) だけで閉じると、後ろに止まり先が無い画面では
        // フォーカスが文書の外へ出て relatedTarget が空になり、メニューが開いたまま残る。
        if (!focusIsInside) return
        triggerRef.current?.focus()
        setOpen(false)
        return
      }
      if (e.key !== 'Escape') return
      // メニューだけを閉じる。囲むモーダルの <dialog> (tar の中身) や、document で Escape を待つ
      // プレビューのドロワーが同じ Escape で閉じないよう、キャプチャで先に受けて既定の動作を止める。
      e.preventDefault()
      if (focusIsInside) triggerRef.current?.focus()
      setOpen(false)
    }
    document.addEventListener('mousedown', onDoc)
    document.addEventListener('keydown', onKey, true)
    return () => {
      document.removeEventListener('mousedown', onDoc)
      document.removeEventListener('keydown', onKey, true)
    }
  }, [open])

  useEffect(() => () => {
    if (feedbackTimer.current != null) window.clearTimeout(feedbackTimer.current)
  }, [])

  // 吹き出しもトップレイヤーに出す。Popover API の無い環境では position:fixed だけで置く。
  useLayoutEffect(() => {
    const bubble = feedbackRef.current
    if (bubble && typeof bubble.showPopover === 'function' && !bubble.matches(':popover-open')) bubble.showPopover()
  }, [feedback])

  // 吹き出しはトリガーの上 (上に余地が無ければ下) に、右端を揃えて出す。
  const showFeedback = (text: string, ok: boolean) => {
    const r = triggerRef.current?.getBoundingClientRect()
    const style: CSSProperties = r
      ? {
          right: Math.max(DROPDOWN_VIEWPORT_MARGIN, Math.round(window.innerWidth - r.right)),
          ...(r.top > 48
            ? { bottom: Math.round(window.innerHeight - r.top + FEEDBACK_GAP) }
            : { top: Math.round(r.bottom + FEEDBACK_GAP) }),
        }
      : { right: DROPDOWN_VIEWPORT_MARGIN, bottom: DROPDOWN_VIEWPORT_MARGIN }
    setFeedback({ text, ok, style })
    if (feedbackTimer.current != null) window.clearTimeout(feedbackTimer.current)
    feedbackTimer.current = window.setTimeout(() => setFeedback(null), COPY_FEEDBACK_MS)
  }

  // 開いていればすぐ移し、閉じていれば開いて置き場所が決まってから移す。
  const focusItem = (index: number) => {
    if (open) {
      itemRefs.current[index]?.focus()
      return
    }
    itemToFocusOnOpen.current = index
    setOpen(true)
  }

  const closeToTrigger = () => {
    triggerRef.current?.focus()
    setOpen(false)
  }

  const onTriggerClick = (e: MouseEvent<HTMLButtonElement>) => {
    // 親行 (FileRow) の onClick=preview を抑止しつつメニューを開く。
    e.stopPropagation()
    // Enter・Space で押したクリックは detail が 0。
    if (e.detail === 0 && !open) focusItem(0)
    else setOpen(o => !o)
  }

  const onTriggerKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    stopRowKeys(e)
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    e.preventDefault()
    focusItem(e.key === 'ArrowDown' ? 0 : items.length - 1)
  }

  const onMenuKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    stopRowKeys(e)
    if (!isListNavigationKey(e.key)) return
    e.preventDefault()
    const current = itemRefs.current.findIndex(item => item === document.activeElement)
    itemRefs.current[moveActiveIndex({ current, key: e.key, count: items.length })]?.focus()
  }

  const closeWhenFocusLeaves = (e: FocusEvent<HTMLDivElement>) => {
    const next = e.relatedTarget
    if (open && next && !e.currentTarget.contains(next)) setOpen(false)
  }

  const onCopy = async (value: string) => {
    closeToTrigger()
    const ok = await copyText(value)
    // 項目の名前 (「S3 URL をコピー」) のままだと、操作の名前と見分けが付かず済んだことが伝わらない。
    showFeedback(ok ? translate('common.copied') : translate('common.copyFailed'), ok)
  }

  let triggerContent = trigger ?? <Ellipsis size={16} aria-hidden="true" />
  if (feedback) {
    triggerContent = feedback.ok
      ? <Check size={16} aria-hidden="true" />
      : <X size={16} aria-hidden="true" />
  }

  return (
    <div ref={root} className="copy-menu" onBlur={closeWhenFocusLeaves}>
      <button
        ref={triggerRef}
        type="button"
        className="icon-button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={ariaLabel}
        tabIndex={tabIndex}
        onClick={onTriggerClick}
        // ↓ ↑ で項目を選んで開く。行 (<tr>) の操作 (Enter/Space のプレビュー、↑↓ の行の移動) を起こさないよう、
        // ここで押したキーは行へ伝えない。native button の click はここで止めても発生するのでメニュー開閉は壊れない。
        onKeyDown={onTriggerKeyDown}
        title={ariaLabel}
      >
        {triggerContent}
      </button>
      {feedback && (
        <span
          ref={feedbackRef}
          role="status"
          popover="manual"
          className={feedback.ok ? 'copy-menu-feedback' : 'copy-menu-feedback is-error'}
          style={feedback.style}
        >
          {feedback.ok && <Check size={13} aria-hidden="true" />}
          {feedback.text}
        </span>
      )}
      {open && (
        <div
          ref={menuRef}
          role="menu"
          popover="manual"
          className="popover menu anchored-popover copy-menu-list"
          aria-label={ariaLabel}
          onKeyDown={onMenuKeyDown}
          style={{
            ...menuStyle,
            // popover の既定 (inset: 0) を、使わない側の辺だけ外す。
            top: menuStyle?.top ?? 'auto',
            bottom: menuStyle?.bottom ?? 'auto',
            // 配置確定前は不可視 (useLayoutEffect が paint 前に確定するのでチラつかない)。
            visibility: menuStyle ? 'visible' : 'hidden',
          }}
        >
          {items.map((it, index) => {
            const ref = (element: HTMLElement | null) => { itemRefs.current[index] = element }
            if (it.kind === 'download') {
              return (
                <a
                  key={it.label}
                  ref={ref}
                  role="menuitem"
                  tabIndex={-1}
                  href={it.href}
                  download={it.filename}
                  className="menu-item"
                  // 親行 (FileRow) の onClick=preview 抑止のため stopPropagation。
                  onClick={e => { e.stopPropagation(); closeToTrigger() }}
                >
                  {it.label}
                </a>
              )
            }
            if (it.kind === 'action') {
              return (
                <button
                  key={it.label}
                  ref={ref}
                  role="menuitem"
                  tabIndex={-1}
                  type="button"
                  className="menu-item"
                  // 親行 (FileRow) の onClick=preview 抑止のため stopPropagation。先にトリガーへ戻しておくと、
                  // 項目が開いたダイアログ (タグを付ける) は閉じたときにトリガーへフォーカスを返す。
                  onClick={e => { e.stopPropagation(); closeToTrigger(); it.onSelect() }}
                >
                  {it.label}
                </button>
              )
            }
            return (
              <button
                key={it.label}
                ref={ref}
                role="menuitem"
                tabIndex={-1}
                type="button"
                className="menu-item copy-menu-item"
                // 親行 (FileRow) の onClick=preview 抑止のため stopPropagation。
                onClick={e => { e.stopPropagation(); void onCopy(it.value) }}
                title={it.display ?? it.value}
              >
                {it.label}
                {/* 入りきらない値は先頭を省いて末尾 (ファイル名) を残す。CSS で右から詰めるので、
                    中身は左から右の向きのまま描くよう向きを分けておく。 */}
                <span className="copy-menu-value"><span dir="ltr">{it.display ?? it.value}</span></span>
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
})
