// S3 パスの欄 (S3PathPanel) に入れた文字列が何を指すかと、「開く」・Enter で移る先を決める。

import type { z } from 'zod'
import type { StorageList } from './api/types'
import { fileLinkToDirRedirect, parseS3Path, storageDirectoryHref, storagePathFromWebUrl } from './route'

export type S3PathInput =
  | { kind: 'empty' }
  /** この画面の Web URL。画面の中のパスへそのまま移る。 */
  | { kind: 'webUrl'; path: string }
  | { kind: 's3'; bucket: string; prefix: string }
  /** s3://bucket/key としても Web URL としても読めない (ほかのサイトの URL など)。 */
  | { kind: 'unreadable' }

export function readS3PathInput(raw: string, origin: string): S3PathInput {
  if (raw.trim() === '') return { kind: 'empty' }
  const path = storagePathFromWebUrl(raw, origin)
  if (path) return { kind: 'webUrl', path }
  const parsed = parseS3Path(raw)
  return parsed ? { kind: 's3', ...parsed } : { kind: 'unreadable' }
}

/** 欄の下に出す一覧の結果。どの入力に対する結果かを持ち、入力が変わった後の古い結果で移らないようにする。 */
export interface S3PathListing {
  bucket: string
  prefix: string
  data: Pick<z.infer<typeof StorageList>, 'directories' | 'files' | 'nextCursor'>
}

export interface OpenTarget {
  href: string
  /** 「〜を開く」に出す場所。 */
  label: string
}

/**
 * 「開く」と Enter で移る先。無ければ null。
 *
 * - Web URL はそのパスへ移る。
 * - 末尾が `/` のパスとバケット直下は、そのディレクトリを指したものとして移る。一覧の取得に失敗した
 *   (バケットが無いなど) ときは移らない。
 * - 末尾に `/` の無いパスは前方一致の途中なので、一覧に同じ名前のディレクトリかファイルがあるときだけ
 *   そこへ移る。ディレクトリを先に見る。
 */
export function findOpenTarget({ connectionId, input, listing, listingFailed }: {
  connectionId: string
  input: S3PathInput
  listing: S3PathListing | null
  listingFailed: boolean
}): OpenTarget | null {
  if (input.kind === 'webUrl') return { href: input.path, label: decodeForDisplay(input.path) }
  if (input.kind !== 's3' || listingFailed) return null
  const { bucket, prefix } = input
  if (prefix === '' || prefix.endsWith('/')) {
    return { href: storageDirectoryHref(connectionId, bucket, prefix), label: `${bucket}/${prefix}` }
  }
  if (listing?.bucket !== bucket || listing.prefix !== prefix) return null
  const directory = listing.data.directories.find(name => name === `${prefix}/`)
  if (directory) return { href: storageDirectoryHref(connectionId, bucket, directory), label: `${bucket}/${directory}` }
  const file = listing.data.files.find(entry => entry.key === prefix)
  if (file) return { href: fileLinkToDirRedirect(connectionId, bucket, file.key), label: `${bucket}/${file.key}` }
  return null
}

// URL の %xx を読める文字に戻す。壊れた %xx を含む URL は、貼られたまま出す。
function decodeForDisplay(path: string): string {
  try {
    return decodeURIComponent(path)
  } catch {
    return path
  }
}
