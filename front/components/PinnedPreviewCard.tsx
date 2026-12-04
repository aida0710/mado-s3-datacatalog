import { Download, X } from 'lucide-react'
import { useCodeLanguage } from '@mado/design-system/react'
import { api } from '../lib/api/client'
import { classify, classifyEntry } from '../lib/api/mime'
import { basename, fullEntryLabel, prettyPrintJson } from '../lib/format'
import { TEXT_HEAD_BYTES } from '../lib/textSniff'
import { CODE_LANGUAGE_STORAGE_KEY } from '../lib/codeLanguage'
import { useSniffedText } from '../lib/useSniffedText'
import { usePinnedPreviews, type PinnedItem } from '../lib/pinnedPreviews'
import { hasViewablePreview, previewAccess } from '../lib/previewAccess'
import { previewItemTitle, type PreviewItemContext } from '../lib/previewItemContext'
import { useCapabilities } from '../lib/useCapabilities'
import { CodeView } from './CodeView'
import { CopyablePath } from './CopyablePath'
import { PreviewImage } from './PreviewImage'
import { PreviewAudio } from './PreviewAudio'
import { PreviewVideo } from './PreviewVideo'
import { PreviewArchive } from './PreviewArchive'
import { PreviewDisabledNotice } from './PreviewDisabledNotice'
import { PreviewItemContextLine } from './PreviewItemContextLine'
import { UnsupportedPreview } from './UnsupportedPreview'
import { useLocale } from '../i18n/useLocale'
import { translate } from '../i18n/translate'

// ピンカード内のテキスト/JSON 表示。url は単体ファイルなら api.textPreviewUrl、
// tar エントリなら api.tarEntryUrl。minify された 1 行 JSON でも潰れないよう固定高さ
// (音声カードのスペクトログラム相当) にして縦横スクロールで読ませる。name は拡張子
// 判定用のファイル名 (単体は key、tar エントリは entryPath)。
function PinnedTextBody({ name, url }: { name: string; url: string }) {
  useLocale()
  const sniffed = useSniffedText(url)

  if (sniffed.status === 'error') return <p className="notice error">{sniffed.message}</p>
  if (sniffed.status === 'loading') return <p className="muted">{translate('common.loading')}</p>
  if (sniffed.status === 'binary') return <UnsupportedPreview />
  return <PinnedText name={name} text={prettyPrintJson(name, sniffed.text)} />
}

// カードは狭いので選択欄は置かず、推測した形式か、プレビューでこの拡張子に選んだ形式で色を付ける。
function PinnedText({ name, text }: { name: string; text: string }) {
  useLocale()
  const code = useCodeLanguage({ storageKey: CODE_LANGUAGE_STORAGE_KEY, fileName: name, text })
  return <CodeView text={text} language={code.language} className="preview-code pinned-text" />
}

function PinnedPreviewBody({ item }: { item: PinnedItem }) {
  useLocale()
  const { connectionId, bucket, key, entryPath } = item
  // ドロワーと同じ判定で出し分ける。本文を取れなくても見せられるものがあるのは、解析だけが
  // 許された音声で、PreviewAudio が波形と情報を出して再生の場所に理由を書く。
  const capabilities = useCapabilities(connectionId)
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
    if (kind === 'image') {
      return (
        <img
          className="preview-image"
          src={api.tarEntryUrl({ connectionId, bucket, key, entry: entryPath })}
          alt={entryPath}
        />
      )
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
  const caps = useCapabilities(connectionId)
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
        {(entryPath != null ? caps.archive : caps.download) && (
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
        <PinnedPreviewBody item={item} />
      </div>
    </div>
  )
}
