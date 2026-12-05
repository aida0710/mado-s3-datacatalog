import { memo, useCallback, useMemo, type KeyboardEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import type { StorageFileEntry, Tag } from '../../lib/api/types'
import { fileExtension } from '../../lib/fileExtension'
import { fmtDateTime, fmtSize } from '../../lib/format'
import { focusPreviewHeading, PREVIEW_DRAWER_ID } from '../../lib/previewFocus'
import { isRowActivation } from '../../lib/rowClick'
import { useCompactLayout } from '../../lib/useCompactLayout'
import { isOwnRowKey, useTableRowNavigation, type RowNavigationProps } from '../../lib/useTableRowNavigation'
import { ActionMenu } from '../ActionMenu'
import { EntryLabel } from './EntryLabel'
import { EntryTagPicker } from './EntryTagPicker'
import { useDirectoryEntryActions, useFileEntryActions, type EntryTagProps } from './useEntryActions'
import { useLocale } from '../../i18n/useLocale'
import { translate } from '../../i18n/translate'

// 一覧の表 (共通の部品の table)。1 行 40px 前後に詰め、名前の列にアイコン・名前・タグ、
// そのすぐ右に拡張子、右にサイズ・更新日、右端に操作のメニュー。行のどこを押しても、ディレクトリは開き、
// ファイルはプレビューを開く (操作のメニューなど行の中のボタンは除く)。接続の権限で見せられるものが
// 無いファイルは開かない。
// 長い名前は 2 行までで省略するので、プレビューを開いて一覧が狭いときやスマホの幅では末尾 (拡張子) が
// 切れる。拡張子の列はどの幅でも出し、どの種類のファイルかを見分けられるようにする。
// 名前の列に MIN_NAME_COLUMN_WIDTH_PX が残らない幅では、列を Name・拡張子・操作だけにし、サイズ・更新日は
// 名前の下の 1 行に回す (compact)。画面の幅ではなく表の入れ物の幅で決める。プレビューのドロワーを開くと、
// 画面が広くても一覧は 400px 台まで狭くなるため。
//
// キーボードでは表全体が 1 つの Tab の止まり先で、↑↓ Home End で行を移り、Enter で開く
// (useTableRowNavigation)。Tab で止まるのは今の行と、その行の「⋯」だけ。

export interface SelectFileOptions {
  /** 履歴を積まずに今の項目を置き換える。↑↓ や前後のボタンで隣のファイルへ移るとき。 */
  replace?: boolean
}

/** ファイルをプレビューで開く。 */
export type SelectFile = (key: string, options?: SelectFileOptions) => void

interface RowLayout {
  /** 列を減らした形。 */
  compact: boolean
}

/**
 * 名前の列に残したい幅。セルの左右の余白 (14px ずつ) とアイコン・すき間 (23px) を除いて、等幅の名前が
 * 20 文字 (dataset-00002.tar.gz ほど) 1 行に入る。2 行まで折り返すので、40 文字ほどまでは全部見える。
 */
const MIN_NAME_COLUMN_WIDTH_PX = 190

/** 列を減らさない形に要る、表の入れ物の幅。名前のほかの列 (拡張子・サイズ・更新日・操作) の幅は CSS で決まる。 */
function fullLayoutWidth(container: HTMLDivElement): number {
  const table = container.querySelector('table')
  const nameHeader = table?.tHead?.rows[0]?.cells[0]
  if (!table || !nameHeader) return 0
  return table.offsetWidth - nameHeader.offsetWidth + MIN_NAME_COLUMN_WIDTH_PX
}

interface DirectoryEntryProps extends EntryTagProps, RowLayout, RowNavigationProps {
  directory: string
  prefix: string
  connectionId: string
  bucket: string
  onTagsChange?: (path: string, tagIds: string[]) => void
}

interface FileEntryProps extends EntryTagProps, RowLayout, RowNavigationProps {
  file: StorageFileEntry
  prefix: string
  connectionId: string
  bucket: string
  /** プレビューで開いている行か (tr.selected)。 */
  selected: boolean
  /** プレビューで見せられるものがあるか。無ければ行を押しても開かない。 */
  previewable: boolean
  onSelectFile?: SelectFile
  onTagsChange?: (path: string, tagIds: string[]) => void
}

// 行ごとに memo 化することで、StorageBrowser が loading フラグなどで再レンダしても、
// エントリが変わらない既存行は描画をスキップできる。各行は items: MenuItem[] を
// 内部で useMemo して ActionMenu の memo を活かす。
const DirectoryRow = memo(function DirectoryRow(props: DirectoryEntryProps) {
  useLocale()
  const {
    directory, connectionId, bucket, allTags, tagIds, onTagsChange, compact, active, onRowFocus, onNavigationKey,
  } = props
  const entry = useDirectoryEntryActions(props)
  const navigate = useNavigate()
  const onKeyDown = (event: KeyboardEvent<HTMLTableRowElement>) => {
    if (!isOwnRowKey(event) || onNavigationKey(event) || event.key !== 'Enter') return
    event.preventDefault()
    navigate(entry.href)
  }
  return (
    <>
      {/* 名前は中クリック・新しいタブが効く本物の <a>。キーボードでは行で Enter を押して開く。
          行の残りの場所を押したときも同じ場所へ移る (スマホで名前を狙わなくてよいように)。 */}
      <tr
        className="entry-row-directory"
        tabIndex={active ? 0 : -1}
        onClick={event => { if (isRowActivation(event)) navigate(entry.href) }}
        onFocus={() => onRowFocus(directory)}
        onKeyDown={onKeyDown}
      >
        <td>
          <EntryLabel kind="directory" tail={entry.tail} tags={entry.tags} href={entry.href} />
        </td>
        <td className="entry-cell-extension" />
        {!compact && <td className="numeric mono entry-cell-empty">-</td>}
        {!compact && <td className="mono entry-cell-empty">-</td>}
        <td className="entry-cell-actions">
          <ActionMenu items={entry.items} ariaLabel={entry.menuLabel} tabIndex={active ? 0 : -1} />
        </td>
      </tr>
      <EntryTagPicker
        open={entry.pickerOpen} onClose={() => entry.setPickerOpen(false)}
        connectionId={connectionId} bucket={bucket} kind="prefix" path={directory} label={entry.tail}
        allTags={allTags} tagIds={tagIds} onTagsChange={onTagsChange}
      />
    </>
  )
})

function fileRowClassName({ selected, previewable }: { selected: boolean; previewable: boolean }): string {
  return ['entry-row-file', selected && 'selected', !previewable && 'no-preview'].filter(Boolean).join(' ')
}

const FileRow = memo(function FileRow(props: FileEntryProps) {
  useLocale()
  const {
    file, connectionId, bucket, allTags, tagIds, onTagsChange, compact, selected, previewable,
    active, onRowFocus, onNavigationKey,
  } = props
  const entry = useFileEntryActions(props)
  const size = fmtSize(file.size)
  const extension = fileExtension(file.key)
  // 日付だけを ISO の文字列から切り出すと UTC の日付になり、日本時間の 0〜9 時の更新は前の日に見える。
  const modified = file.lastModified ? fmtDateTime(file.lastModified) : ''
  const onKeyDown = (event: KeyboardEvent<HTMLTableRowElement>) => {
    if (!isOwnRowKey(event) || onNavigationKey(event)) return
    if (!previewable || (event.key !== 'Enter' && event.key !== ' ')) return
    event.preventDefault()
    // 開いている行でもう一度押したら、プレビューの見出しへ移る。一覧の後ろのプレビューまで Tab でたどらずに済む。
    if (selected) focusPreviewHeading()
    else entry.select()
  }
  return (
    <>
      {/* 見せられるものがあるファイルは、行全体がボタン (押す・Enter・Space でプレビュー)。
          無ければ押しても開かない (開いても「この接続では無効」としか出ないため)。 */}
      <tr
        className={fileRowClassName({ selected, previewable })}
        role={previewable ? 'button' : undefined}
        tabIndex={active ? 0 : -1}
        aria-current={selected ? 'true' : undefined}
        onClick={event => { if (previewable && isRowActivation(event)) entry.select() }}
        onFocus={() => onRowFocus(file.key)}
        onKeyDown={onKeyDown}
      >
        <td>
          <EntryLabel kind="file" tail={entry.tail} tags={entry.tags} fileKey={file.key} />
          {compact && (
            <div className="entry-meta">
              {size}{modified && ` · ${modified}`}
            </div>
          )}
        </td>
        <td className="mono entry-cell-extension" title={extension || undefined}>{extension}</td>
        {!compact && <td className="numeric mono">{size}</td>}
        {!compact && <td className="mono">{modified}</td>}
        <td className="entry-cell-actions">
          <ActionMenu items={entry.items} ariaLabel={entry.menuLabel} tabIndex={active ? 0 : -1} />
        </td>
      </tr>
      <EntryTagPicker
        open={entry.pickerOpen} onClose={() => entry.setPickerOpen(false)}
        connectionId={connectionId} bucket={bucket} kind="file" path={file.key} label={entry.tail}
        allTags={allTags} tagIds={tagIds} onTagsChange={onTagsChange}
      />
    </>
  )
})

interface Props {
  dirs: string[]
  files: StorageFileEntry[]
  prefix: string
  connectionId: string
  bucket: string
  onSelectFile?: SelectFile
  /** プレビューで開いているファイルのキー。その行を選択中にする。 */
  selectedKey?: string | null
  /** プレビューで見せられるものがあるファイルのキー (StorageBrowser が接続の権限から決める)。ほかの行は押しても開かない。 */
  previewableKeys: readonly string[]
  allTags?: Tag[]
  /** タグ機能の全体トグル (Settings → 機能)。false ならタグ関連の導線を出さない。 */
  tagsEnabled?: boolean
  tagsByPath?: Record<string, string[]>
  onTagsChange?: (path: string, tagIds: string[]) => void
}

export function EntryTable({
  dirs, files, prefix, connectionId, bucket, onSelectFile, selectedKey = null, previewableKeys,
  allTags = [], tagsByPath = {}, onTagsChange, tagsEnabled = true,
}: Props) {
  useLocale()
  const { ref: containerRef, compact } = useCompactLayout(fullLayoutWidth)
  const previewable = useMemo(() => new Set(previewableKeys), [previewableKeys])
  const rowIds = useMemo(() => [...dirs, ...files.map(f => f.key)], [dirs, files])
  const previewOpen = selectedKey != null
  const { tbodyRef, activeRowId, onRowFocus, moveFocus } = useTableRowNavigation({ rowIds, preferredRowId: selectedKey })
  const onNavigationKey = useCallback((event: KeyboardEvent<HTMLTableRowElement>): boolean => {
    const index = moveFocus(event)
    if (index === null) return false
    // プレビューを開いている間は、移った先のファイルを開く (音声は再生ボタンを押すまで鳴らない)。
    // ディレクトリや見せられないファイルの行では、開いているファイルをそのままにする。
    // 移るたびに履歴を積まない (積むと、一覧より前の画面へ戻るのに、戻るを移った回数だけ押すことになる)。
    const rowId = rowIds[index]
    if (previewOpen && rowId !== undefined && previewable.has(rowId)) onSelectFile?.(rowId, { replace: true })
    return true
  }, [moveFocus, rowIds, previewOpen, previewable, onSelectFile])
  const shared = { prefix, connectionId, bucket, allTags, onTagsChange, tagsEnabled, compact, onRowFocus, onNavigationKey }
  return (
    <div ref={containerRef} className={compact ? 'table-scroll entry-table compact' : 'table-scroll entry-table'}>
      <table aria-controls={previewOpen ? PREVIEW_DRAWER_ID : undefined}>
        <thead>
          <tr>
            <th scope="col">{translate('entryTable.name')}</th>
            <th scope="col" className="entry-col-extension">{translate('entryTable.extension')}</th>
            {!compact && <th scope="col" className="numeric entry-col-size">{translate('entryTable.size')}</th>}
            {!compact && <th scope="col" className="entry-col-modified">{translate('entryTable.modified')}</th>}
            <th scope="col" className="entry-col-actions"><span className="sr-only">{translate('common.actions')}</span></th>
          </tr>
        </thead>
        <tbody ref={tbodyRef}>
          {/* 並びは rowIds と同じにする (useTableRowNavigation が行の番号で引く)。 */}
          {dirs.map(d => (
            <DirectoryRow key={d} directory={d} tagIds={tagsByPath[d] ?? []} active={d === activeRowId} {...shared} />
          ))}
          {files.map(f => (
            <FileRow
              key={f.key}
              file={f}
              tagIds={tagsByPath[f.key] ?? []}
              selected={f.key === selectedKey}
              previewable={previewable.has(f.key)}
              active={f.key === activeRowId}
              onSelectFile={onSelectFile}
              {...shared}
            />
          ))}
        </tbody>
      </table>
    </div>
  )
}
