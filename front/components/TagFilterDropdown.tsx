// タグの絞り込み。帯には「タグで絞り込み (n)」のボタンだけを置き、押すと検索欄とチェックボックスの一覧を開く。
// 一覧の上の帯 (storage/TagFilterBar) とタグ検索 (TagSearchView) で同じものを使う。
//
// キーボード: ボタンを Enter・Space・↓ で開くと検索欄へ移る (マウスで開いたときは移らない。狭い画面で画面の
// キーボードが一覧を覆うため)。検索欄の ↓ で一覧へ、一覧の中は ↑↓ Home End で移り、Space で選ぶ。一覧は Tab の
// 止まり先を 1 つにする (タグが多くても Tab で抜けられるように)。Escape で閉じてボタンへ戻り、Tab でフォーカスが
// 外へ出たときも閉じる。外側を押しても閉じる。
import { useEffect, useId, useRef, useState, type ChangeEvent, type FocusEvent, type KeyboardEvent, type MouseEvent } from 'react'
import { flushSync } from 'react-dom'
import { ChevronDown, Search, Tags } from 'lucide-react'
import { isListNavigationKey, moveActiveIndex } from '@mado/design-system/list-navigation'
import { useAnchoredPopover, usePopover } from '@mado/design-system/react'
import type { Tag } from '../lib/api/types'
import { TagBadge } from './TagBadge'
import { useLocale } from '../i18n/useLocale'
import { translate } from '../i18n/translate'

// ポップオーバーの幅。タグの名前 (32 文字まで) の多くが、チェックボックスと並んで 1 行に収まる幅。
const POPOVER_MIN_WIDTH = 300
const POPOVER_MAX_WIDTH = 340
// 高さの上限。一覧 (.tag-filter-options) だけがスクロールし、検索欄と選択数は見えたままにする。
const POPOVER_MAX_HEIGHT = 420

interface Props {
  tags: Tag[]
  selected: Set<string>
  onToggle: (tagId: string) => void
  onClear: () => void
}

export function TagFilterDropdown({ tags, selected, onToggle, onClear }: Props) {
  useLocale()
  // 外側を押したとき・Escape で閉じ、Escape では開くボタンへフォーカスを戻す (デザインシステムの部品)。
  const { container, isOpen, open, close } = usePopover()
  const triggerRef = useRef<HTMLButtonElement>(null)
  const popoverRef = useRef<HTMLDivElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  const popoverId = useId()
  const [query, setQuery] = useState('')
  // 一覧の中で Tab の止まり先にするタグ。最後にフォーカスしたもの。
  const [activeTagId, setActiveTagId] = useState<string | null>(null)
  // キーボードで開いたときだけ、置き場所が決まってから検索欄へ移す (不可視の間はフォーカスを受けない)。
  const focusSearchWhenReady = useRef(false)
  const placement = useAnchoredPopover({
    isOpen: isOpen, anchorRef: triggerRef, popoverRef,
    minWidth: POPOVER_MIN_WIDTH, maxWidth: POPOVER_MAX_WIDTH, maxHeight: POPOVER_MAX_HEIGHT,
  })
  const isReady = placement !== undefined

  useEffect(() => {
    if (!isOpen || !isReady || !focusSearchWhenReady.current) return
    focusSearchWhenReady.current = false
    searchRef.current?.focus()
  }, [isOpen, isReady])

  // 選んだタグを先頭に寄せる。開いたときに、何で絞っているかが一覧の上で分かるように。
  const orderedTags = [...tags.filter(tag => selected.has(tag.id)), ...tags.filter(tag => !selected.has(tag.id))]
  const normalizedQuery = query.trim().toLowerCase()
  const shownTags = orderedTags.filter(tag => tag.name.toLowerCase().includes(normalizedQuery))
  const tabStopTagId = shownTags.some(tag => tag.id === activeTagId) ? activeTagId : shownTags[0]?.id

  const openPopover = ({ focusSearch }: { focusSearch: boolean }) => {
    setQuery('')
    focusSearchWhenReady.current = focusSearch
    open()
  }

  const onTriggerClick = (event: MouseEvent<HTMLButtonElement>) => {
    if (isOpen) close()
    // Enter・Space で押したクリックは detail が 0。
    else openPopover({ focusSearch: event.detail === 0 })
  }

  const onTriggerKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key !== 'ArrowDown') return
    event.preventDefault()
    if (isOpen && isReady) searchRef.current?.focus()
    else openPopover({ focusSearch: true })
  }

  const optionCheckboxes = () => [...(popoverRef.current?.querySelectorAll<HTMLInputElement>('.tag-filter-options input') ?? [])]

  const onSearchKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== 'ArrowDown') return
    event.preventDefault()
    const checkboxes = optionCheckboxes()
    ;(checkboxes.find(checkbox => checkbox.tabIndex === 0) ?? checkboxes[0])?.focus()
  }

  const onOptionsKeyDown = (event: KeyboardEvent<HTMLUListElement>) => {
    if (!isListNavigationKey(event.key)) return
    event.preventDefault()
    const checkboxes = optionCheckboxes()
    const current = checkboxes.findIndex(checkbox => checkbox === document.activeElement)
    checkboxes[moveActiveIndex({ current, key: event.key, count: checkboxes.length })]?.focus()
  }

  // 選ぶとタグが先頭へ、外すと元の位置へ動く (orderedTags)。動いたチェックボックスへのフォーカスは React が
  // 戻すが、一覧のスクロールは元のままなので、フォーカスのあるチェックボックスが見えない所へ行くことがある
  // (外したタグが下の方へ戻るとき)。同期で描き直してから、見える所までスクロールする。
  const toggleTag = (event: ChangeEvent<HTMLInputElement>, tagId: string) => {
    const checkbox = event.currentTarget
    flushSync(() => onToggle(tagId))
    // jsdom には scrollIntoView が無いので、SecretNotice と同じく無ければ呼ばない。
    if (document.activeElement === checkbox) checkbox.scrollIntoView?.({ block: 'nearest' })
  }

  // 「クリア」は選択が無いと押せなくなり、押したボタンからフォーカスが消えるので、検索欄へ移す。
  const clearSelection = () => {
    onClear()
    searchRef.current?.focus()
  }

  // Tab で中の部品を順に移り、最後の部品から外へ出たら閉じる。
  const closeWhenFocusLeaves = (event: FocusEvent<HTMLDivElement>) => {
    const next = event.relatedTarget
    if (isOpen && next && !event.currentTarget.contains(next)) close()
  }

  return (
    <div className="tag-filter-dropdown" ref={container} onBlur={closeWhenFocusLeaves}>
      <button
        ref={triggerRef}
        type="button"
        className="button small tag-filter-trigger"
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        aria-controls={isOpen ? popoverId : undefined}
        data-filtering={selected.size > 0}
        onClick={onTriggerClick}
        onKeyDown={onTriggerKeyDown}
      >
        <Tags size={14} aria-hidden="true" />
        {translate('tagFilterDropdown.filterByTag')}
        {selected.size > 0 && <span>({selected.size})</span>}
        <ChevronDown size={14} aria-hidden="true" />
      </button>
      {isOpen && (
        // tabIndex={-1}: 中の文字や余白を押したときにフォーカスを中に留め、Escape でボタンへ戻れるようにする。
        <div
          ref={popoverRef}
          id={popoverId}
          role="dialog"
          aria-label={translate('tagFilterDropdown.filterByTag')}
          popover="manual"
          tabIndex={-1}
          className="popover anchored-popover tag-filter-popover"
          style={{
            ...placement,
            // popover の既定 (inset: 0) を、使わない側の辺だけ外す。
            top: placement?.top ?? 'auto',
            bottom: placement?.bottom ?? 'auto',
            visibility: isReady ? 'visible' : 'hidden',
          }}
        >
          <label className="toolbar-search tag-filter-search">
            <Search size={14} aria-hidden="true" />
            <input
              ref={searchRef}
              type="search"
              placeholder={translate('tagFilterDropdown.searchTags')}
              aria-label={translate('tagFilterDropdown.searchTags')}
              value={query}
              onChange={event => setQuery(event.target.value)}
              onKeyDown={onSearchKeyDown}
            />
          </label>
          {shownTags.length === 0
            ? <p className="muted tag-filter-no-match">{translate('tagFilterDropdown.noMatchingTags')}</p>
            : (
              <ul className="tag-filter-options" onKeyDown={onOptionsKeyDown}>
                {shownTags.map(tag => (
                  <li key={tag.id}>
                    <label className="checkbox-field">
                      <input
                        type="checkbox"
                        checked={selected.has(tag.id)}
                        tabIndex={tag.id === tabStopTagId ? 0 : -1}
                        onFocus={() => setActiveTagId(tag.id)}
                        onChange={event => toggleTag(event, tag.id)}
                      />
                      <TagBadge tag={tag} />
                    </label>
                  </li>
                ))}
              </ul>
            )}
          <div className="tag-filter-popover-footer">
            <span className="muted">{translate('tagFilterDropdown.selectedCount', { value0: selected.size })}</span>
            <button type="button" className="button small" disabled={selected.size === 0} onClick={clearSelection}>
              {translate('common.clear')}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
