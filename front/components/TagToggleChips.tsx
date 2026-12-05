import { Check } from 'lucide-react'
import type { Tag } from '../lib/api/types'
import { TagColorDot } from './TagBadge'
import { useLocale } from '../i18n/useLocale'
import { translate } from '../i18n/translate'

interface Props {
  tags: Tag[]
  selected: Set<string>
  onToggle: (tagId: string) => void
  onClear: () => void
}

/** タグを押して選択の on / off を切り替えるボタン群。何か選んでいればクリアも出す。
 *  一覧の絞り込みとタグ検索で同じ見た目と並びにする。選択中は地と枠をアクセントの色にし、
 *  色だけに頼らないようチェックの印も付ける。帯の幅に収まらなければ折り返し、
 *  帯より長い名前は省略して title で全体を見せる (styles/storage.css)。 */
export function TagToggleChips({ tags, selected, onToggle, onClear }: Props) {
  useLocale()
  // 選んだタグを先頭に寄せる。タグが多いとチップが何行にも折り返し、何で絞っているかが見えなくなるため。
  const orderedTags = [...tags.filter(tag => selected.has(tag.id)), ...tags.filter(tag => !selected.has(tag.id))]
  return (
    <>
      {orderedTags.map(tag => {
        const pressed = selected.has(tag.id)
        return (
          <button
            key={tag.id}
            type="button"
            className="tag-chip"
            onClick={() => onToggle(tag.id)}
            aria-pressed={pressed}
            title={tag.name}
          >
            <TagColorDot color={tag.color} />
            <span className="tag-chip-name">{tag.name}</span>
            {pressed && <Check size={12} aria-hidden="true" />}
          </button>
        )
      })}
      {selected.size > 0 && (
        <button type="button" className="button small" onClick={onClear}>{translate('common.clear')}</button>
      )}
    </>
  )
}
