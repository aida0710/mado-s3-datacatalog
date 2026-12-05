import { GetObjectCommand, NoSuchKey } from '@aws-sdk/client-s3'
import type { Context } from 'hono'
import { Readable } from 'node:stream'
import type { ObjectRequest } from './_storageRequest.js'
import { TarScanPendingError } from '../lib/tar-scan-budget.js'
import { RequestQueueFullError } from '../lib/shared-requests.js'
import { TarIndexLimitError } from '../lib/tar-index-store.js'
import { TarScanLimitError } from '../lib/tar-stream.js'
import { apiError } from '../lib/api-error.js'
import { explainStorageError, type ExplainedError } from '../lib/storageError.js'

/** プレビューで開こうとしたオブジェクトの場所。 */
export type ObjectLocation = Pick<ObjectRequest, 'bucket' | 'key'>

// 共有 URL の先が消えたとき、「not found」だけでは何が無いのか分からないので、対象の場所を文に入れる。
export function objectNotFoundMessage({ bucket, key }: ObjectLocation): string {
  return `object not found: s3://${bucket}/${key}`
}

/**
 * オブジェクトを開くときの S3 のエラーを、API のエラーにする。一覧や README と同じく、鍵が断られた (403) のは
 * storage_access_denied、バケットが無いのは bucket_not_found にする (lib/storageError.ts)。
 * オブジェクトが無いときは、どのオブジェクトかを文に入れる。HEAD の 404 は本文が無く、
 * バケットが無いのかオブジェクトが無いのかを見分けられないので、オブジェクトが無いとして扱う。
 * S3 のエラーに見えないものは null (呼び出し側で扱う)。
 */
export function explainObjectError(error: unknown, object: ObjectLocation): ExplainedError | null {
  if (error instanceof NoSuchKey) return { status: 404, code: 'not_found', message: objectNotFoundMessage(object) }
  const explained = explainStorageError(error)
  if (explained?.code === 'not_found') return { ...explained, message: objectNotFoundMessage(object) }
  return explained
}

export function storageError(c: Context, error: unknown, object: ObjectLocation): Response {
  if (error instanceof TarIndexLimitError) return c.json(apiError('archive_index_too_large', error.message), 413)
  if (error instanceof TarScanLimitError) {
    return c.json({ ...apiError('preview_limit_exceeded', error.message), limitBytes: error.limitBytes }, 413)
  }
  if (error instanceof TarScanPendingError) {
    return c.json(apiError('archive_index_pending', error.message), 202, { 'Retry-After': '1', 'X-Tar-Index-Pending': '1', 'Cache-Control': 'private, no-store' })
  }
  if (error instanceof RequestQueueFullError) return c.json(apiError('request_queue_full', error.message), 503, { 'Retry-After': '1' })
  // 412・416 は Range と If-Match の結果で、ストレージの不調ではないので先に分ける。
  const status = (error as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode
  if (status === 412) return c.json(apiError('object_changed', 'object changed; retry the request'), 412)
  if (status === 416) return c.json(apiError('range_not_satisfiable', 'range not satisfiable'), 416)
  const explained = explainObjectError(error, object) ?? {
    status: 500, code: 'storage_request_failed', message: 'storage request failed',
  } satisfies ExplainedError
  // 無いオブジェクトは利用者の操作で普通に起きるので、ストレージ側の失敗だけをログに残す。
  if (explained.status >= 500) {
    console.error('storage preview failed', { name: error instanceof Error ? error.name : 'unknown', status })
  }
  return c.json(apiError(explained.code, explained.message), explained.status)
}

interface OpenedObject {
  body: Readable
  contentLength: number | undefined
  /** Range 指定時に S3 が返す "bytes a-b/total"。無ければ全体を返している。 */
  contentRange: string | undefined
}

/** GetObject を開いて本文ストリームを返す。失敗は storageError で Response にする。 */
export async function openObject(
  c: Context,
  { storage, bucket, key }: ObjectRequest,
  options: { range?: string; etag?: string; signal?: AbortSignal } = {},
): Promise<OpenedObject | Response> {
  try {
    const response = await storage.send(new GetObjectCommand({ Bucket: bucket, Key: key, Range: options.range, IfMatch: options.etag }), { abortSignal: options.signal })
    return {
      body: response.Body as unknown as Readable,
      contentLength: response.ContentLength,
      contentRange: response.ContentRange,
    }
  } catch (error) {
    return storageError(c, error, { bucket, key })
  }
}

/** 開いたオブジェクトをそのまま流す。Content-Range があれば 206 で返す。 */
export function streamObject(opened: OpenedObject, headers: Record<string, string>): Response {
  const merged: Record<string, string> = { 'Cache-Control': 'private, no-store', ...headers }
  if (opened.contentLength != null) merged['Content-Length'] = String(opened.contentLength)
  if (opened.contentRange) merged['Content-Range'] = opened.contentRange
  return new Response(
    // Web Streamの既定はチャンク数で数えるため、バイト数で背圧をかける。
    Readable.toWeb(opened.body, {
      strategy: { highWaterMark: opened.body.readableHighWaterMark, size: (chunk: Uint8Array) => chunk.byteLength },
    }) as unknown as ReadableStream<Uint8Array>,
    { status: opened.contentRange ? 206 : 200, headers: merged },
  )
}
