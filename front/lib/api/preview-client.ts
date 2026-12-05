import type { z } from 'zod'
import { TarPreview } from './types'
import { SHORT_CACHE_TTL_MS, TTLCache } from './cache'
import { buildUrl, cacheKey, fetchApiResponse, storagePath } from './http'
import { loadTarPreviewStream, type TarPreviewCallbacks } from './tar-preview-stream'
import { joinTarPageLoad, startTarPageLoad } from './tar-page-loads'
export type { TarEntry, TarPreviewCallbacks } from './tar-preview-stream'

const tarCache = new TTLCache<z.infer<typeof TarPreview>>(SHORT_CACHE_TTL_MS)

/** 本文の先頭を読んだ結果。 */
export interface PreviewHead {
  bytes: Uint8Array
  /** 続きがある (API が上限で切った X-Preview-Truncated、ブラウザが maxBytes で読むのをやめた、全体の大きさより短く読んだ)。 */
  truncated: boolean
  /** オブジェクト (tar のエントリ) 全体のバイト数 (X-Preview-Total-Bytes)。API が返さなければ null。 */
  totalBytes: number | null
}

/** X-Preview-Total-Bytes を読む。数でなければ、分からないものとして null にする。 */
function totalBytesOf(headers: Headers): number | null {
  const value = headers.get('X-Preview-Total-Bytes')
  const totalBytes = value === null ? NaN : Number(value)
  return Number.isSafeInteger(totalBytes) && totalBytes >= 0 ? totalBytes : null
}

// preview 系の URL と、ブラウザ側で本文を扱う取得。画像 / 音声 / 動画は URL を
// そのまま要素に渡し、テキストと tar だけ JS で読む。
export const previewClient = {
  textPreviewUrl: (connectionId: string, bucket: string, key: string): string =>
    buildUrl(storagePath(connectionId, '/preview/text'), { bucket, key }),

  imageUrl: (connectionId: string, bucket: string, key: string): string =>
    buildUrl(storagePath(connectionId, '/preview/image'), { bucket, key }),

  audioUrl: (connectionId: string, bucket: string, key: string): string =>
    buildUrl(storagePath(connectionId, '/preview/audio'), { bucket, key }),

  videoUrl: (connectionId: string, bucket: string, key: string): string =>
    buildUrl(storagePath(connectionId, '/preview/video'), { bucket, key }),

  // 任意のキーをそのままダウンロードする URL。バックエンドが
  // Content-Disposition: attachment を付けるためブラウザはファイル保存を促す。
  downloadUrl: (connectionId: string, bucket: string, key: string): string =>
    buildUrl(storagePath(connectionId, '/preview/raw'), { bucket, key }),

  // `<img src>` / audio・video / download用のtarエントリ本体へのURL形式。
  //
  // maxBytes を渡すと、サーバーはエントリの先頭 maxBytes だけを抽出して返す
  // (head モード)。テキストかどうか見るだけの用途で 100MB のエントリを丸ごと
  // 取得させないために使う。**<img src> / audio・video / downloadでは付けないこと**
  // — 本体が途中で切れる。
  tarEntryUrl: ({ connectionId, bucket, key, entry, maxBytes }: {
    connectionId: string; bucket: string; key: string; entry: string; maxBytes?: number
  }): string =>
    buildUrl(storagePath(connectionId, '/preview/tar-entry'), {
      bucket, key, entry,
      maxBytes: maxBytes != null ? String(maxBytes) : undefined,
    }),

  // URL の先頭 maxBytes だけ読み、残りは reader.cancel() で捨てる。
  //
  // テキストかどうか見るときはtarEntryUrlのmaxBytesも指定し、
  // サーバーで先頭取得、ブラウザで読み取り打ち切りの両方を行う。
  // 続きがあるかと全体の大きさは、API のヘッダーで知る。読んだ長さが上限ちょうどでも、ちょうどその大きさの
  // ファイルなら続きは無い。
  readHead: async (url: string, maxBytes: number): Promise<PreviewHead> => {
    const res = await fetchApiResponse(url)
    const truncatedByApi = res.headers.get('X-Preview-Truncated') === '1'
    const totalBytes = totalBytesOf(res.headers)
    // 続きがあるか。API が切ったと知らせたか、ブラウザが読んだ分より多く受け取ったか、全体の大きさより短く読んだか。
    // 最後のは、MDC_PREVIEW_TEXT_LIMIT が maxBytes より大きく、受け取った区切りがちょうど maxBytes だったとき用。
    const hasMore = (readLength: number, receivedMore: boolean): boolean =>
      truncatedByApi || receivedMore || (totalBytes !== null && totalBytes > readLength)
    // body が無い環境 (TS の型上 nullable) では stream を刻めない。せめて maxBytes で切る。
    if (!res.body) {
      const whole = new Uint8Array(await res.arrayBuffer())
      const bytes = whole.slice(0, maxBytes)
      return { bytes, truncated: hasMore(bytes.length, whole.length > maxBytes), totalBytes }
    }

    const reader = res.body.getReader()
    const chunks: Uint8Array[] = []
    let total = 0
    let readToEnd = false
    try {
      while (total < maxBytes) {
        const { done, value } = await reader.read()
        if (done) {
          readToEnd = true
          break
        }
        chunks.push(value)
        total += value.length
      }
    } finally {
      // 既に done でも cancel は解決する。打ち切り時はここで残りの転送が止まる。
      await reader.cancel().catch(() => { /* 二重 cancel は無視 */ })
    }

    const out = new Uint8Array(Math.min(total, maxBytes))
    let offset = 0
    for (const chunk of chunks) {
      const take = Math.min(chunk.length, out.length - offset)
      out.set(chunk.subarray(0, take), offset)
      offset += take
    }
    // 上限まで読んでやめたときは、残りがあったかを読まずに捨てている。上限より多く受け取っていたなら続きがある。
    return { bytes: out, truncated: hasMore(out.length, !readToEnd && total > maxBytes), totalBytes }
  },

  tarPreview: ({ connectionId, bucket, key, limit, offset, ...callbacks }: {
    connectionId: string; bucket: string; key: string; limit?: number; offset?: number
  } & TarPreviewCallbacks): Promise<z.infer<typeof TarPreview>> => {
    // (offset, limit) 単位でキャッシュ。同じページを再表示しても再 download しない。
    // tar.gz / tar.xz は 1 ページめくるたびにアーカイブ全体を再 download/decode
    // しているので効果が大きい。コールバック (onMode/onEntry/onProgress) は
    // キャッシュヒット時には呼ばれない (= 進捗 UI が出ないが、瞬時に終わる)。
    // 読み込み中のページを開いたときは、その読み込みの進み具合を受け取る (tar-page-loads)。
    const pageKey = cacheKey('tar', connectionId, bucket, key, offset ?? 0, limit ?? 0)
    let startedLoad = false
    const page = tarCache.get(pageKey, () => {
      startedLoad = true
      return startTarPageLoad(pageKey, callbacks, sharedCallbacks =>
        loadTarPreviewStream(buildUrl(storagePath(connectionId, '/preview/tar'), {
          bucket,
          key,
          limit:  limit  != null ? String(limit)  : undefined,
          offset: offset != null ? String(offset) : undefined,
        }), sharedCallbacks))
    })
    // キャッシュは読み込みを始めるとき loader をその場で (await より前に) 呼ぶので、ここで startedLoad は決まっている。
    // 自分で始めていなければ、読み込み中の Promise を受け取ったか、読み込み済みの値を受け取った。
    if (!startedLoad) joinTarPageLoad(pageKey, callbacks)
    return page
  },

  // 1 アーカイブの全ページを破棄 (手動 refresh などから呼ぶ)。
  invalidateTarPreview: (connectionId: string, bucket: string, key: string): void => {
    tarCache.invalidatePrefix(cacheKey('tar', connectionId, bucket, key))
  },

  lastFetched: {
    tar: ({ connectionId, bucket, key, limit, offset }: {
      connectionId: string; bucket: string; key: string; limit?: number; offset?: number
    }): Date | null => {
      const at = tarCache.getFetchedAt(cacheKey('tar', connectionId, bucket, key, offset ?? 0, limit ?? 0))
      return at != null ? new Date(at) : null
    },
  },
}
