// ピンのカードと同期プレイヤーのトラックで、ファイル名の下に出す「どこのファイルか」の 1 行。
// 画面にはファイル名 (basename) しか出せないので、接続・バケット・フォルダを添えて、
// 同じ名前のファイル (train/ と validation/、元の音声と処理後の音声) を取り違えないようにする。
import { basename } from './format'
import type { PreviewItemTarget } from './previewItemId'

export interface PreviewItem extends PreviewItemTarget {
  id: string
}

export interface PreviewItemContextSegment {
  text: string
  /** 同じ名前のファイルが並ぶとき、ほかと違う部分。強調して見分けやすくする。 */
  differs: boolean
}

export interface PreviewItemContext {
  /** 接続の一覧を読めていなければ null。 */
  connectionName: string | null
  /** 接続名・バケット・フォルダの順。読めていない接続名と、バケット直下のフォルダは入れない。 */
  segments: PreviewItemContextSegment[]
}

// 比べる部分。接続は名前でなく ID で比べる (名前を読む前でも、別の接続なら違いとして扱える)。
type SegmentKind = 'connection' | 'bucket' | 'folder'
const SEGMENT_KINDS: SegmentKind[] = ['connection', 'bucket', 'folder']

function parentFolder(path: string): string {
  const separator = path.lastIndexOf('/')
  return separator < 0 ? '' : path.slice(0, separator)
}

// tar のエントリ名の先頭の「./」(tar を . から作ると付く)。場所としては何も足さないので外す。
const CURRENT_DIRECTORY_PREFIX = /^\.(\/|$)/

// tar の中のエントリは「アーカイブ › エントリのフォルダ」までを場所にする。
function folderOf({ key, entryPath }: PreviewItemTarget): string {
  if (entryPath == null) return parentFolder(key)
  const entryFolder = parentFolder(entryPath).replace(CURRENT_DIRECTORY_PREFIX, '')
  return entryFolder ? `${key} › ${entryFolder}` : key
}

function comparedValue(item: PreviewItem, kind: SegmentKind): string {
  if (kind === 'connection') return item.connectionId
  if (kind === 'bucket') return item.bucket
  return folderOf(item)
}

/** 画面に出すファイル名。同じ名前かどうかもこれで比べる。 */
export function previewItemFileName({ key, entryPath }: PreviewItemTarget): string {
  return basename(entryPath ?? key)
}

/**
 * 並んでいる項目ごとの「どこのファイルか」。同じファイル名の項目どうしで違う部分に differs を付ける。
 * connectionNames は接続 ID から名前への対応で、読めていない接続は名前を出さない。
 */
export function previewItemContexts(
  items: PreviewItem[],
  connectionNames: ReadonlyMap<string, string>,
): Map<string, PreviewItemContext> {
  const contexts = new Map<string, PreviewItemContext>()
  for (const item of items) {
    const fileName = previewItemFileName(item)
    const sameNameItems = items.filter(other => previewItemFileName(other) === fileName)
    const differs = (kind: SegmentKind): boolean =>
      sameNameItems.some(other => comparedValue(other, kind) !== comparedValue(item, kind))
    const connectionName = connectionNames.get(item.connectionId) ?? null
    const texts: Record<SegmentKind, string | null> = {
      connection: connectionName,
      bucket: item.bucket,
      folder: folderOf(item) || null,
    }
    const segments = SEGMENT_KINDS.flatMap(kind => {
      const text = texts[kind]
      return text == null ? [] : [{ text, differs: differs(kind) }]
    })
    contexts.set(item.id, { connectionName, segments })
  }
  return contexts
}

/** ホバーで見せる説明。接続名 (読めていれば) と、省略しないフルパス。 */
export function previewItemTitle(context: PreviewItemContext | undefined, fullPath: string): string {
  return context?.connectionName ? `${context.connectionName}\n${fullPath}` : fullPath
}
