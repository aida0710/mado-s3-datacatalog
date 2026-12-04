import type { KeyboardEvent } from 'react'
import { Folder } from 'lucide-react'
import { api } from '../lib/api/client'
import { classify } from '../lib/api/mime'
import type { TarEntry } from '../lib/api/preview-client'
import { isDirectoryEntry } from '../lib/archiveEntries'
import { fmtSize } from '../lib/format'
import { usePinnedPreviews } from '../lib/pinnedPreviews'
import { usePlayerDeck } from '../lib/playerDeck'
import { absoluteUrl, tarEntryWebUrl } from '../lib/route'
import { CopyMenu, type MenuItem } from './CopyMenu'
import { useLocale } from '../i18n/useLocale'
import { translate } from '../i18n/translate'

interface Props {
  connectionId: string
  bucket: string
  archiveKey: string
  entries: TarEntry[]
  onOpen: (entry: TarEntry) => void
}

/** tar の中身の表。ファイルの行は押すとプレビューを開き、⋯ でピン留めやダウンロードを選べる。 */
export function ArchiveEntryTable({ connectionId, bucket, archiveKey, entries, onOpen }: Props) {
  useLocale()
  return (
    <div className="table-scroll">
      <table className="preview-archive-table">
        <thead>
          <tr>
            <th>{translate('entryTable.name')}</th>
            <th className="numeric">{translate('entryTable.size')}</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {entries.map(entry => isDirectoryEntry(entry)
            ? <DirectoryRow key={entry.name} entry={entry} />
            : (
              <FileRow
                key={entry.name}
                connectionId={connectionId}
                bucket={bucket}
                archiveKey={archiveKey}
                entry={entry}
                onOpen={onOpen}
              />
            ))}
        </tbody>
      </table>
    </div>
  )
}

// "./" のようなディレクトリの行。開いても「通常のファイルではない」と出るだけなので押せなくする。
function DirectoryRow({ entry }: { entry: TarEntry }) {
  return (
    <tr className="preview-archive-directory">
      <td className="preview-archive-name mono">
        <span className="preview-archive-directory-name">
          <Folder size={14} aria-hidden="true" />
          {entry.name}
        </span>
      </td>
      <td className="numeric nowrap muted">-</td>
      <td></td>
    </tr>
  )
}

function FileRow({ connectionId, bucket, archiveKey, entry, onOpen }: Omit<Props, 'entries'> & { entry: TarEntry }) {
  useLocale()
  const deck = usePlayerDeck()
  const { addPin } = usePinnedPreviews()
  const items: MenuItem[] = [
    ...(classify(entry.name) === 'audio' ? [{
      kind: 'action' as const,
      label: translate('common.addToPlayer'),
      onSelect: () => deck.addTrack({
        label: entry.name,
        connectionId, bucket, key: archiveKey, entryPath: entry.name,
      }),
    }] : []),
    // 種別で出し分けない (EntryTable と同じ理由)。
    {
      kind: 'action' as const,
      label: translate('common.pin'),
      onSelect: () => addPin({ connectionId, bucket, key: archiveKey, entryPath: entry.name }),
    },
    {
      kind: 'download',
      label: translate('previewArchive.downloadThisEntry'),
      href: api.tarEntryUrl({ connectionId, bucket, key: archiveKey, entry: entry.name }),
      filename: entry.name.split('/').pop() ?? entry.name,
    },
    // 人に送る用 (このエントリを開いた状態で復元される) と、
    // curl / VLC / <audio src> にそのまま食わせる生データ用。
    // どちらもクリップボードに載せるので絶対 URL にする。
    {
      kind: 'copy',
      label: translate('common.copyWebUrl'),
      value: absoluteUrl(tarEntryWebUrl({ connectionId, bucket, tarKey: archiveKey, entryPath: entry.name })),
    },
    {
      kind: 'copy',
      label: translate('common.copyRawDataUrl'),
      value: absoluteUrl(api.tarEntryUrl({ connectionId, bucket, key: archiveKey, entry: entry.name })),
    },
  ]
  return (
    <tr
      role="button"
      tabIndex={0}
      onClick={() => onOpen(entry)}
      onKeyDown={(event: KeyboardEvent<HTMLTableRowElement>) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          onOpen(entry)
        }
      }}
    >
      <td className="preview-archive-name mono">{entry.name}</td>
      <td className="numeric nowrap muted">{fmtSize(entry.size)}</td>
      <td className="preview-archive-actions">
        <CopyMenu items={items} />
      </td>
    </tr>
  )
}
