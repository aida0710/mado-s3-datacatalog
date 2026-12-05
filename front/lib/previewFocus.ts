// 一覧の表 (EntryTable) とプレビューのドロワー (PreviewDrawer) は、StorageBucket の下の兄弟の部品で、
// 互いの要素を参照で渡し合えない。そこで、表が aria-controls でドロワーの id を指し、フォーカスの
// 行き来 (開いた行 ⇄ ドロワーの見出し) はこの id と、開いている行の aria-current でたどる。

/** プレビューのドロワーの id。プレビューを開いている間、一覧の表が aria-controls でこれを指す。 */
export const PREVIEW_DRAWER_ID = 'storage-preview-drawer'

/** ドロワーの見出し (開いているファイルのパス) の id。 */
export const PREVIEW_HEADING_ID = 'storage-preview-heading'

const PREVIEW_LIST_SELECTOR = `[aria-controls="${PREVIEW_DRAWER_ID}"]`

/** プレビューの見出しへフォーカスを移す。 */
export function focusPreviewHeading(): void {
  document.getElementById(PREVIEW_HEADING_ID)?.focus()
}

/** プレビューを操る一覧 (表) の中の要素か。 */
export function isInPreviewList(element: Element): boolean {
  return element.closest(PREVIEW_LIST_SELECTOR) !== null
}

/**
 * 開いているファイルの行。ページを送ってその行が無ければ、一覧の今の行 (Tab で入る行)。
 * 一覧がプレビューを指していない (プレビューを閉じた) ときは null。
 */
export function findPreviewedRow(): HTMLElement | null {
  const list = document.querySelector(PREVIEW_LIST_SELECTOR)
  return list?.querySelector<HTMLElement>('tbody tr[aria-current="true"]')
    ?? list?.querySelector<HTMLElement>('tbody tr[tabindex="0"]')
    ?? null
}

/** 開いているファイルの行 (findPreviewedRow) へフォーカスを戻す。戻した先が無ければ false。 */
export function focusPreviewedRow(): boolean {
  const row = findPreviewedRow()
  row?.focus()
  return row != null
}
