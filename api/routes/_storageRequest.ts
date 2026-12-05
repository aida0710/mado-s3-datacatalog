import type { S3Client } from '@aws-sdk/client-s3'
import type { Context } from 'hono'
import { z } from 'zod'
import { apiError } from '../lib/api-error.js'
import { isPossibleBucketName } from '../shared/bucket-name.js'

export type GetStorage = (connectionId: string) => Promise<S3Client>

/**
 * `:connectionId` パスパラメータに対応するストレージクライアントを解決する。
 * 失敗した場合はそのまま返せる Response (400 / 404) を返す。呼び出し元パターン:
 *
 *   const r = await resolveStorageOrFail(c, deps.getStorage)
 *   if (r instanceof Response) return r
 *   const storage = r
 */
export async function resolveStorageOrFail(
  c: Context,
  getStorage: GetStorage,
): Promise<S3Client | Response> {
  const connectionId = c.req.param('connectionId')
  if (!connectionId) return c.json(apiError('invalid_request', 'connectionId required'), 400)
  try {
    return await getStorage(connectionId)
  } catch (e) {
    if (e instanceof Error && (e as { code?: string }).code === 'NOT_FOUND') {
      return c.json(apiError('not_found', 'connection not found'), 404)
    }
    throw e
  }
}

// URL を貼ったときの `http:` のような、どの実装でもバケット名にならない文字列は S3 に送らない。
// 送ると S3 の 400 が 500 (storage request failed) になり、何が悪いのか分からない。
const IMPOSSIBLE_BUCKET_NAME_REASON = 'bucket names cannot contain spaces or any of : / ? # \\'

/** 本文で受け取るバケット名。バケット名になりえない文字列は、項目ごとの理由つきの 400 にする。 */
export const BucketName = z.string().min(1).refine(isPossibleBucketName, IMPOSSIBLE_BUCKET_NAME_REASON)

/** クエリで受け取ったバケット名がバケット名になりえなければ、そのまま返せる 400 を返す。 */
export function rejectImpossibleBucketName(c: Context, bucket: string): Response | null {
  if (isPossibleBucketName(bucket)) return null
  return c.json(apiError('invalid_request', `invalid bucket name ${JSON.stringify(bucket)}: ${IMPOSSIBLE_BUCKET_NAME_REASON}`), 400)
}

export interface ObjectRequest {
  storage: S3Client
  bucket: string
  key: string
}

/**
 * `:connectionId` に加えて `?bucket=&key=` で 1 オブジェクトを指す request を解決する。
 * preview 系のように「接続 + バケット + キー」を必ず揃える route で使う。
 * 呼び出し元パターンは resolveStorageOrFail と同じで、Response が返ったらそのまま返す。
 */
export async function resolveObjectOrFail(
  c: Context,
  getStorage: GetStorage,
): Promise<ObjectRequest | Response> {
  const storage = await resolveStorageOrFail(c, getStorage)
  if (storage instanceof Response) return storage
  const bucket = c.req.query('bucket')
  const key = c.req.query('key')
  if (!bucket || !key) {
    return c.json(apiError('invalid_request', 'bucket and key required'), 400)
  }
  return rejectImpossibleBucketName(c, bucket) ?? { storage, bucket, key }
}
