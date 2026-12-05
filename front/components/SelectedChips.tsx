import type { ReactNode } from 'react'
import { X } from 'lucide-react'
import { moveKeyboardFocusPast } from '../lib/moveKeyboardFocusPast'

interface Props {
  /** 札を並べる枠のクラス。枠の余白と文字の大きさは、使う画面で決める。 */
  className: string
  /** 札の組の名前 (読み上げ用)。 */
  label: string
  /** 札の前に添える見出し。 */
  prefix?: ReactNode
  chips: ReadonlyArray<{ id: string; name: string }>
  /** 札のボタンの名前。押すと選択から外れることが分かる文にする。 */
  removeLabel: (name: string) => string
  onRemove: (id: string) => void
}

/**
 * 選んだものを、押すと外れる札で並べる。一覧が内側でスクロールしても、何を選んだかをここで確かめて外せる。
 * Access Tokens の接続と、接続のホワイトリストのユーザーで使う。
 */
export function SelectedChips({ className, label, prefix, chips, removeLabel, onRemove }: Props) {
  return (
    <div className={className} role="group" aria-label={label}>
      {prefix}
      {chips.map(chip => (
        <button type="button" className="button small" key={chip.id}
          onClick={click => { moveKeyboardFocusPast(click.currentTarget, click); onRemove(chip.id) }}
          aria-label={removeLabel(chip.name)}>
          {chip.name}<X size={14} aria-hidden="true" />
        </button>
      ))}
    </div>
  )
}
