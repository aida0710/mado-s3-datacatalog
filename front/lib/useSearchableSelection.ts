import { useState, type ChangeEvent, type KeyboardEvent } from 'react'

/**
 * 検索欄で絞り込みながら、一覧のチェックで選ぶ欄の状態。Access Tokens の接続と、接続のホワイトリストのユーザーで使う。
 * 選んだものは、検索に合わなくても一覧から隠さない。並びは変えず、チェックした行がその場から動かないようにする。
 */
export function useSearchableSelection<Choice extends { id: string }>({ choices, selectedIds, searchTextOf }: {
  choices: readonly Choice[]
  selectedIds: readonly string[]
  /** 検索で照らし合わせる文字列 (名前・id など)。大文字と小文字は区別しない。 */
  searchTextOf: (choice: Choice) => string
}) {
  const [query, setQuery] = useState('')
  const normalizedQuery = query.trim().toLowerCase()
  const isSelected = (choice: Choice) => selectedIds.includes(choice.id)
  const matches = choices.filter(choice => isSelected(choice) || searchTextOf(choice).toLowerCase().includes(normalizedQuery))
  const selectedChoices = choices.filter(isSelected)
  const searchInputProps = {
    value: query,
    onChange: (event: ChangeEvent<HTMLInputElement>) => setQuery(event.target.value),
    // 絞り込みは打つたびに効いている。Enter で囲んでいるフォームを送らないようにする。
    onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => { if (event.key === 'Enter') event.preventDefault() },
  }
  return { searchInputProps, matches, selectedChoices }
}
