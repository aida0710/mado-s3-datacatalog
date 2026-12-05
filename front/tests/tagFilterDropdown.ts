import { act, fireEvent, screen } from '@testing-library/react'

/**
 * タグの絞り込み (TagFilterDropdown) のボタン。名前は「タグで絞り込み」に、選んだ数「(n)」が付く。
 * 一覧の帯とタグ検索の両方のテストから使う。
 */
export function getTagFilterButton(): HTMLElement {
  return screen.getByRole('button', { name: /^タグで絞り込み/ })
}

/** タグの絞り込みを開く。開いていればそのまま。 */
export async function openTagFilter(): Promise<void> {
  // 一覧の読み込みで描かれた直後は、usePopover の最初の effect (閉じた状態にそろえる) がまだ走っておらず、
  // 先に押して開いても、その effect で閉じ直される。effect を流してから押す。
  await act(async () => {})
  const button = getTagFilterButton()
  if (button.getAttribute('aria-expanded') !== 'true') fireEvent.click(button)
}

/** タグの絞り込みを開いて、名前のタグのチェックボックスを押す。 */
export async function clickTagInFilter(tagName: string): Promise<void> {
  await openTagFilter()
  fireEvent.click(screen.getByRole('checkbox', { name: tagName }))
}

/** 開いたタグの絞り込みに並ぶタグの名前 (上から順に)。 */
export function tagFilterOptionNames(): string[] {
  return screen.getAllByRole('checkbox').map(checkbox => checkbox.closest('label')?.textContent ?? '')
}
