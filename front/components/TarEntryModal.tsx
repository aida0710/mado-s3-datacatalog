import type { ReactNode } from 'react'
import { Check, Download, Headphones, Link, Pin } from 'lucide-react'
import { Dialog } from '@mado/design-system/react'
import { api } from '../lib/api/client'
import { classifyEntry } from '../lib/api/mime'
import { fmtSize } from '../lib/format'
import { absoluteUrl, tarEntryWebUrl } from '../lib/route'
import { usePinnedPreviews } from '../lib/pinnedPreviews'
import { usePlayerDeck } from '../lib/playerDeck'
import { TEXT_HEAD_BYTES } from '../lib/textSniff'
import { useSniffedText } from '../lib/useSniffedText'
import { CopyMenu, type MenuItem } from './CopyMenu'
import { ImageView } from './ImageView'
import { PreviewAudio } from './PreviewAudio'
import { PreviewVideo } from './PreviewVideo'
import { TextPreviewBody } from './TextPreviewBody'
import { UnsupportedPreview } from './UnsupportedPreview'
import { useLocale } from '../i18n/useLocale'
import { translate } from '../i18n/translate'

interface Props {
  connectionId: string
  bucket: string
  archiveKey: string
  // size / type は任意。共有 URL (?entry=) から直接開いたエントリは、ページングされた
  // 一覧の今のページに載っているとは限らず、そのときサイズを引く手段がない。
  // 本文は name から自前でフェッチするので、開くのに必要なのは name だけ。
  entry: { name: string; size?: number; type?: string }
  onClose: () => void
}

/** ピン留めと同期プレイヤーのトラックは、どちらも接続・バケット・キー・エントリで 1 つに決まる。 */
interface EntryTarget { connectionId: string; bucket: string; key: string; entryPath?: string }

function isSameTarget(a: EntryTarget, b: EntryTarget): boolean {
  return a.connectionId === b.connectionId && a.bucket === b.bucket && a.key === b.key && a.entryPath === b.entryPath
}

/**
 * tar の中の 1 エントリのプレビュー。プレビューのドロワーやピン留めの上に重ねるダイアログ。
 * 見出しはエントリ名、その下にどのアーカイブの中か (とサイズ) を出す。
 * モーダルの <dialog> はトップレイヤーに出るので、ドロワー (sticky) や画面下のドック (fixed) の
 * 中に置いても、それらの重なりに隠れない。
 */
export function TarEntryModal({ connectionId, bucket, archiveKey, entry, onClose }: Props) {
  useLocale()
  const kind = classifyEntry(entry.name)
  // <img src> / DL / 生データ URL は本体を全部要る。
  const url = api.tarEntryUrl({ connectionId, bucket, key: archiveKey, entry: entry.name })
  // テキスト判定は先頭だけで足りる。head モードでサーバーに 100MB を解凍させない。
  const headUrl = api.tarEntryUrl({ connectionId, bucket, key: archiveKey, entry: entry.name, maxBytes: TEXT_HEAD_BYTES })
  const { pins, addPin } = usePinnedPreviews()
  const deck = usePlayerDeck()
  const target: EntryTarget = { connectionId, bucket, key: archiveKey, entryPath: entry.name }
  // 留めたカードは背面の暗いドックに出て見えにくいので、ボタンの側で留めたことを示す。
  const alreadyPinned = pins.some(pin => isSameTarget(pin, target))
  const pinLabel = alreadyPinned ? translate('previewDrawer.pinned') : translate('common.pin')
  const addedToPlayer = deck.tracks.some(track => isSameTarget(track, target))
  // 人に送る用 (このエントリを開いた状態で復元される) と、curl / VLC 用の生データ。
  // どちらもクリップボードに載せるので絶対 URL にする (相対のままだと受け取った
  // 側でホストが分からない)。
  const copyItems: MenuItem[] = [
    {
      kind: 'copy',
      label: translate('common.copyWebUrl'),
      value: absoluteUrl(tarEntryWebUrl({ connectionId, bucket, tarKey: archiveKey, entryPath: entry.name })),
    },
    { kind: 'copy', label: translate('common.copyRawDataUrl'), value: absoluteUrl(url) },
  ]
  // エントリの操作。本文の種別によらず、本文の上の帯の右端に並べる。
  const actions = (
    <>
      {/* 聞き比べたいと思ったその場で、同期プレイヤーへ送れるようにする。 */}
      {kind === 'audio' && (
        <button
          type="button"
          className="button small"
          onClick={() => deck.addTrack({ ...target, label: entry.name })}
          disabled={addedToPlayer}
        >
          {addedToPlayer ? <Check size={14} aria-hidden="true" /> : <Headphones size={14} aria-hidden="true" />}
          {addedToPlayer ? translate('tarEntryModal.addedToPlayer') : translate('common.addToPlayer')}
        </button>
      )}
      <button
        type="button"
        className="icon-button"
        onClick={() => addPin(target)}
        disabled={alreadyPinned}
        data-pinned={alreadyPinned ? 'true' : undefined}
        aria-label={pinLabel}
        title={pinLabel}
      >
        <Pin size={16} fill={alreadyPinned ? 'currentColor' : 'none'} aria-hidden="true" />
      </button>
      <CopyMenu items={copyItems} trigger={<Link size={16} aria-hidden="true" />} ariaLabel={translate('tarEntryModal.copyUrl')} />
      <a
        className="icon-button"
        href={url}
        download={entry.name.split('/').pop()}
        aria-label={translate('common.download', { value0: entry.name })}
        title={translate('common.download2')}
      >
        <Download size={16} aria-hidden="true" />
      </a>
    </>
  )

  return (
    <Dialog
      title={entry.name}
      subtitle={
        <>
          {archiveKey}
          {entry.size != null && <>{' · '}<span>{fmtSize(entry.size)}</span></>}
        </>
      }
      onClose={onClose}
      closeLabel={translate('tarEntryModal.closeEntry')}
      size="extra-wide"
      // プレビューを見るだけのダイアログなので、背景のクリックでも閉じる。
      closesOnBackdropClick
    >
      <div className="dialog-body preview-stack">
        {/* 画像 / 音声 / 動画以外はすべてテキストとして開こうとする。
            中身がバイナリなら EntryText が「プレビュー非対応」を出す。 */}
        {kind === 'image' && <ImageView src={url} name={entry.name} actions={actions} />}
        {(kind === 'audio' || kind === 'video') && (
          <>
            <EntryToolbar>{actions}</EntryToolbar>
            {kind === 'audio'
              ? (
                <PreviewAudio
                  key={`${connectionId}|${bucket}|${archiveKey}|${entry.name}`}
                  connectionId={connectionId}
                  bucket={bucket}
                  k={archiveKey}
                  entryPath={entry.name}
                />
              )
              : (
                <PreviewVideo
                  key={`${connectionId}|${bucket}|${archiveKey}|${entry.name}`}
                  connectionId={connectionId}
                  bucket={bucket}
                  k={archiveKey}
                  entryPath={entry.name}
                />
              )}
          </>
        )}
        {kind !== 'image' && kind !== 'audio' && kind !== 'video' && (
          <EntryText url={headUrl} name={entry.name} totalBytes={entry.size} actions={actions} />
        )}
      </div>
    </Dialog>
  )
}

/** 本文の上の帯。操作を右端に並べる。 */
function EntryToolbar({ children }: { children: ReactNode }) {
  return (
    <div className="preview-toolbar">
      <div className="preview-actions">{children}</div>
    </div>
  )
}

function EntryText({ url, name, totalBytes, actions }: {
  url: string
  name: string
  totalBytes?: number
  actions: ReactNode
}) {
  useLocale()
  const sniffed = useSniffedText(url)

  if (sniffed.status === 'text') {
    return <TextPreviewBody name={name} text={sniffed.text} truncated={sniffed.truncated} totalBytes={totalBytes} actions={actions} />
  }
  // 読み込み中・バイナリ・取得の失敗でも、ピン留めとダウンロードは使えるよう帯は出す。
  // ただしエントリが無いときは、留めても落としても「無い」だけなので出さない。
  const showsActions = !(sniffed.status === 'error' && sniffed.notFound)
  return (
    <>
      {showsActions && <EntryToolbar>{actions}</EntryToolbar>}
      {sniffed.status === 'error' && <p className="notice error">{sniffed.message}</p>}
      {sniffed.status === 'loading' && <p className="muted">{translate('common.loading')}</p>}
      {sniffed.status === 'binary' && <UnsupportedPreview />}
    </>
  )
}
