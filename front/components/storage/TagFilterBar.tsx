import { Link } from 'react-router-dom'
import type { Tag } from '../../lib/api/types'
import { TagToggleChips } from '../TagToggleChips'
import { useLocale } from '../../i18n/useLocale'
import { translate } from '../../i18n/translate'

interface Props {
  tags: Tag[]              // 今表示中の行に実際に出現する候補タグのみ
  selected: Set<string>
  onToggle: (tagId: string) => void
  onClear: () => void
  /** 同じ場所の配下をタグ検索で探す画面 (?view=tags&bucket=&prefix=) の URL。 */
  searchBelowHref: string
}

// 一覧の上の帯に並べる、タグの絞り込み。選んだタグのいずれかを含む行だけに絞る (OR)。
// クライアント側フィルタ — 取得済みの一覧データに対して行う。
// 絞り込めるのは今のページの行だけなので、配下全体から探すタグ検索への入口を隣に置く。
export function TagFilterBar({ tags, selected, onToggle, onClear, searchBelowHref }: Props) {
  useLocale()
  if (tags.length === 0) return null
  return (
    <div className="toolbar-item">
      <span className="muted">{translate('tagFilterBar.filterByTag')}</span>
      <TagToggleChips tags={tags} selected={selected} onToggle={onToggle} onClear={onClear} />
      <Link to={searchBelowHref}>{translate('tagFilterBar.searchBelowByTag')}</Link>
    </div>
  )
}
