import { Download, X } from 'lucide-react'
import { api } from '../lib/api/client'
import { classify, classifyEntry } from '../lib/api/mime'
import { basename, fullEntryLabel } from '../lib/format'
import { TEXT_HEAD_BYTES } from '../lib/textSniff'
import { useSniffedText } from '../lib/useSniffedText'
import type { Capabilities } from '../lib/api/types'
import { usePinnedPreviews, type PinnedItem } from '../lib/pinnedPreviews'
import { hasViewablePreview, previewAccess } from '../lib/previewAccess'
import { previewItemTitle, type PreviewItemContext } from '../lib/previewItemContext'
import { useLoadedCapabilities } from '../lib/useCapabilities'
import { CopyablePath } from './CopyablePath'
import { ImageView } from './ImageView'
import { PreviewImage } from './PreviewImage'
import { PreviewAudio } from './PreviewAudio'
import { PreviewVideo } from './PreviewVideo'
import { PreviewArchive } from './PreviewArchive'
import { PreviewDisabledNotice } from './PreviewDisabledNotice'
import { PreviewItemContextLine } from './PreviewItemContextLine'
import { TextPreviewBody } from './TextPreviewBody'
import { UnsupportedPreview } from './UnsupportedPreview'
import { useLocale } from '../i18n/useLocale'
import { translate } from '../i18n/translate'

// ピンカード内のテキスト/JSON 表示。url は単体ファイルなら api.textPreviewUrl、
// tar エントリなら api.tarEntryUrl。name は拡張子判定用のファイル名 (単体は key、tar エントリは entryPath)。
// ドロワーと同じ TextPreviewBody で描き、先頭だけ読んだことや行数、折り返しをカードでも分かるようにする。
// 本文はカードの高さの残りに広げ、minify された 1 行 JSON でも潰れないよう縦横スクロールで読ませる。
// カードは幅 320px で帯を並べきれないので、TextPreviewBody が帯を詰めた形にする (「表示形式」の文字は読み上げだけに残す)。
function PinnedTextBody({ name, url }: { name: string; url: string }) {
  useLocale()
  const sniffed = useSniffedText(url)

  if (sniffed.status === 'error') return <p className="notice error">{sniffed.message}</p>
  if (sniffed.status === 'loading') return <p className="muted">{translate('common.loading')}</p>
  if (sniffed.status === 'binary') return <UnsupportedPreview />
  return (
    <div className="preview-stack pinned-text">
      <TextPreviewBody name={name} text={sniffed.text} truncated={sniffed.truncated} totalBytes={sniffed.totalBytes} />
    </div>
  )
}

function PinnedPreviewBody({ item, capabilities }: { item: PinnedItem; capabilities: Capabilities }) {
  useLocale()
  const { connectionId, bucket, key, entryPath } = item
  // ドロワーと同じ判定で出し分ける。本文を取れなくても見せられるものがあるのは、解析だけが
  // 許された音声で、PreviewAudio が波形と情報を出して再生の場所に理由を書く。
  const access = previewAccess(item, capabilities)
  if (!hasViewablePreview(access)) return <PreviewDisabledNotice capability={access.contentCapability} />
  if (!access.content) {
    return <PreviewAudio connectionId={connectionId} bucket={bucket} k={key} entryPath={entryPath} />
  }
  if (entryPath != null) {
    const kind = classifyEntry(entryPath)
    if (kind === 'audio') {
      return <PreviewAudio connectionId={connectionId} bucket={bucket} k={key} entryPath={entryPath} />
    }
    // 単体の画像と同じく、解像度と大きさを出し、押すと原寸で見られるようにする。
    if (kind === 'image') {
      return <ImageView src={api.tarEntryUrl({ connectionId, bucket, key, entry: entryPath })} name={entryPath} />
    }
    if (kind === 'video') {
      return <PreviewVideo connectionId={connectionId} bucket={bucket} k={key} entryPath={entryPath} />
    }
    // 画像・音声・動画以外はすべてテキスト表示に落とし、中身で判定する。
    // head モードで先頭だけ抽出させる。バイナリエントリのために 100MB を
    // サーバーで解凍させない (レスポンスも 64KB で済む)。
    return (
      <PinnedTextBody
        name={entryPath}
        url={api.tarEntryUrl({ connectionId, bucket, key, entry: entryPath, maxBytes: TEXT_HEAD_BYTES })}
      />
    )
  }
  // 単体ファイルも同じ。画像・音声・アーカイブ以外はテキスト表示に落とし、中身で判定する。
  const kind = classify(key)
  if (kind === 'image')   return <PreviewImage connectionId={connectionId} bucket={bucket} k={key} />
  if (kind === 'audio')   return <PreviewAudio connectionId={connectionId} bucket={bucket} k={key} />
  if (kind === 'video')   return <PreviewVideo connectionId={connectionId} bucket={bucket} k={key} />
  if (kind === 'archive') return <PreviewArchive connectionId={connectionId} bucket={bucket} k={key} />
  return <PinnedTextBody name={key} url={api.textPreviewUrl(connectionId, bucket, key)} />
}

/**
 * 画面下のドックに並べる、ピン留めしたプレビューのカード。上の帯にファイル名と操作、その下に
 * 「接続名 / バケット / フォルダ」。context は並んでいるカードどうしを比べて BottomDock が作る。
 */
export function PinnedPreviewCard({ item, context }: { item: PinnedItem; context?: PreviewItemContext }) {
  useLocale()
  const { removePin } = usePinnedPreviews()
  const { connectionId, bucket, key, entryPath } = item
  // ピンカードは <Routes> の外 (BottomDock) に居るので connectionId を明示して引く。
  // 許可を読み終えるまでは中身を取りに行かない。全許可として取りに行くと、許されていない接続では
  // 403 になり、エラーが一瞬出てから理由の文に替わる。
  const caps = useLoadedCapabilities(connectionId)
  const fullPath = fullEntryLabel({ bucket, key, entryPath })
  const filename = basename(entryPath ?? key)
  const downloadUrl = entryPath != null
    ? api.tarEntryUrl({ connectionId, bucket, key, entry: entryPath })
    : api.downloadUrl(connectionId, bucket, key)

  return (
    <div className="pinned-card">
      <header className="pinned-card-header">
        <CopyablePath text={filename} fullPath={fullPath} title={previewItemTitle(context, fullPath)} />
        {/* tar エントリのダウンロードは archive 権限側 (中身の取り出し) が担当する。 */}
        {caps && (entryPath != null ? caps.archive : caps.download) && (
          <a
            className="icon-button"
            href={downloadUrl}
            download={filename}
            aria-label={translate('common.download', { value0: filename })}
            title={translate('common.download2')}
          >
            <Download size={16} aria-hidden="true" />
          </a>
        )}
        <button
          type="button"
          className="icon-button"
          onClick={() => removePin(item.id)}
          aria-label={translate('pinnedPreviewCard.unpin', { value0: filename })}
          title={translate('pinnedPreviewCard.unpin2')}
        >
          <X size={16} aria-hidden="true" />
        </button>
      </header>
      <PreviewItemContextLine context={context} />
      <div className="pinned-card-body">
        {caps ? <PinnedPreviewBody item={item} capabilities={caps} /> : <p className="muted">{translate('common.loading')}</p>}
      </div>
    </div>
  )
}
