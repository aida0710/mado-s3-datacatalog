import type { MouseEventHandler } from 'react'

interface FocusableDisabledProps {
  'aria-disabled'?: true
  onClick?: MouseEventHandler<HTMLButtonElement>
}

/**
 * 押せない間もフォーカスを残すボタンの属性。押した結果で押せなくなるボタン (読み込み中のページャ、最後のページの
 * 「次へ」、押すと「済み」になるピン留め) に disabled を付けると、フォーカスが body へ落ち、キーボードで続けて
 * 操作できなくなる。aria-disabled なら Tab の止まり先に残り、読み上げは押せないことを伝える。押しても何もしない。
 * 見た目は styles/common.css の [aria-disabled='true'] の規則で、disabled のボタンとそろえる。
 */
export function focusableDisabledProps({ disabled, onClick }: { disabled: boolean; onClick?: MouseEventHandler<HTMLButtonElement> }): FocusableDisabledProps {
  return disabled ? { 'aria-disabled': true } : { onClick }
}
