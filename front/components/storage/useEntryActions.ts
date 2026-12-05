import { useCallback, useState } from 'react'
import { api } from '../../lib/api/client'
import { classify } from '../../lib/api/mime'
import type { StorageFileEntry, Tag } from '../../lib/api/types'
import { canPinFile } from '../../lib/canPinFile'
import { absoluteUrl, encPath } from '../../lib/route'
import { usePlayerDeck } from '../../lib/playerDeck'
import { usePinnedPreviews } from '../../lib/pinnedPreviews'
import { useCapabilities } from '../../lib/useCapabilities'
import { useCanEditTagAssignments } from '../../lib/useCanEditTagAssignments'
import type { MenuItem } from '../CopyMenu'
import type { SelectFile } from './EntryTable'
import { useLocalizedMemo } from '../../i18n/useLocalizedMemo'
import { useLocale } from '../../i18n/useLocale'
import { translate } from '../../i18n/translate'

// 一覧の行の URL・メニュー・タグ・選択の扱い。ここに寄せて、描画側 (EntryTable) は
// 行の組み立てだけにする。
//
// 行のメニューの並びは、どの種類の行でも「開く系 (同期プレイヤー・ピン留め) → タグ → ダウンロード →
// コピー」にそろえる。行の種類で同じ項目の位置が変わると、目で探し直すことになるため。

export interface EntryTagProps {
  allTags: Tag[]
  tagIds: string[]
  /** タグ機能の全体トグル (Settings → 機能)。false ならタグ関連の導線を出さない。 */
  tagsEnabled: boolean
}

interface DirectoryEntryInput extends EntryTagProps {
  directory: string
  prefix: string
  connectionId: string
  bucket: string
}

/** 表示は現ディレクトリ基準で末尾を切る。検索中は effectivePrefix が
 *  `prefix + q` だが、入っているキーは prefix で始まるのでそのまま slice。 */
function tailOf(key: string, prefix: string): string {
  return key.startsWith(prefix) ? key.slice(prefix.length) : key
}

function assignedTags({ allTags, tagIds, tagsEnabled }: EntryTagProps): Tag[] {
  return tagsEnabled ? allTags.filter(t => tagIds.includes(t.id)) : []
}

/** 行のメニューのボタンの名前。どの行も「アクション」だけだと、読み上げでどのエントリの操作か分からない。 */
function menuLabelOf(tail: string): string {
  return translate('copyMenu.actionsFor', { value0: tail })
}

// メニューの項目の名前は、開くダイアログの見出し (タグを付ける) と同じ言葉にする。
function assignTagsItem(openPicker: () => void): MenuItem {
  return { kind: 'action', label: translate('tagPicker.assignTags'), onSelect: openPicker }
}

export function useDirectoryEntryActions({
  directory, prefix, connectionId, bucket, allTags, tagIds, tagsEnabled,
}: DirectoryEntryInput) {
  useLocale()
  const [pickerOpen, setPickerOpen] = useState(false)
  const canEditTagAssignments = useCanEditTagAssignments()
  const showsTagPicker = tagsEnabled && canEditTagAssignments
  const href = `/storage/${encodeURIComponent(connectionId)}/${encodeURIComponent(bucket)}/${encPath(directory)}`
  const s3Url = `s3://${bucket}/${directory}`
  const webUrl = absoluteUrl(href)
  const items = useLocalizedMemo<MenuItem[]>(() => [
    ...(showsTagPicker ? [assignTagsItem(() => setPickerOpen(true))] : []),
    { kind: 'copy', label: translate('common.copyWebUrl'), value: webUrl },
    { kind: 'copy', label: translate('common.copyS3Url'), value: s3Url },
  ], [webUrl, s3Url, showsTagPicker])
  const tail = tailOf(directory, prefix)
  return {
    tail,
    href,
    tags: assignedTags({ allTags, tagIds, tagsEnabled }),
    items,
    menuLabel: menuLabelOf(tail),
    pickerOpen,
    setPickerOpen,
  }
}

interface FileEntryInput extends EntryTagProps {
  file: StorageFileEntry
  prefix: string
  connectionId: string
  bucket: string
  /** プレビューで見せられるものがあるか (hasViewablePreview)。ピン留めを出すかの判定に使う。 */
  previewable: boolean
  onSelectFile?: SelectFile
}

export function useFileEntryActions({
  file, prefix, connectionId, bucket, previewable, onSelectFile, allTags, tagIds, tagsEnabled,
}: FileEntryInput) {
  useLocale()
  const deck = usePlayerDeck()
  const pinned = usePinnedPreviews()
  const [pickerOpen, setPickerOpen] = useState(false)
  const canEditTagAssignments = useCanEditTagAssignments()
  const showsTagPicker = tagsEnabled && canEditTagAssignments
  const select = useCallback(() => onSelectFile?.(file.key), [onSelectFile, file.key])
  // Web URL は dashboard origin + 現在ナビゲーション + ?preview=<key>。
  // 別ユーザに送ると「直リンクで preview drawer が開く」共有 URL になる。
  const webUrl = absoluteUrl(
    `/storage/${encodeURIComponent(connectionId)}/${encodeURIComponent(bucket)}/${encPath(prefix)}`
    + `?preview=${encodeURIComponent(file.key)}`,
  )
  const s3Url = `s3://${bucket}/${file.key}`
  const downloadUrl = api.downloadUrl(connectionId, bucket, file.key)
  const filename = file.key.split('/').pop() ?? 'file'
  const isAudio = classify(file.key) === 'audio'
  const capabilities = useCapabilities(connectionId)
  const items = useLocalizedMemo<MenuItem[]>(() => [
    // デッキ (同期再生) は音声本体を読むので preview 権限が要る。
    ...(isAudio && capabilities.preview ? [{
      kind: 'action' as const,
      label: translate('common.addToPlayer'),
      onSelect: () => deck.addTrack({
        label: filename, connectionId, bucket, key: file.key,
      }),
    }] : []),
    // ドロワーと同じ判定 (canPinFile) で出す。テキストかどうかは中身を見るまで分からないので、
    // テキストの拡張子に限らず出す。バイナリをピンしてもカードに「プレビュー非対応」と出るだけで実害はない。
    ...(canPinFile({ key: file.key, viewable: previewable }) ? [{
      kind: 'action' as const,
      label: translate('common.pin'),
      onSelect: () => pinned.addPin({ connectionId, bucket, key: file.key }),
    }] : []),
    ...(showsTagPicker ? [assignTagsItem(() => setPickerOpen(true))] : []),
    ...(capabilities.download
      ? [{ kind: 'download' as const, label: translate('useEntryActions.downloadThisFile'), href: downloadUrl, filename }]
      : []),
    { kind: 'copy',     label: translate('common.copyWebUrl'),           value: webUrl },
    { kind: 'copy',     label: translate('common.copyS3Url'),            value: s3Url },
  ], [
    isAudio, capabilities.preview, capabilities.download, previewable, showsTagPicker, deck, pinned,
    connectionId, bucket, file.key, downloadUrl, webUrl, s3Url, filename,
  ])
  const tail = tailOf(file.key, prefix)
  return {
    tail,
    tags: assignedTags({ allTags, tagIds, tagsEnabled }),
    items,
    menuLabel: menuLabelOf(tail),
    select,
    pickerOpen,
    setPickerOpen,
  }
}
