import { ListBucketsCommand, S3Client } from '@aws-sdk/client-s3'
import { NodeHttpHandler } from '@smithy/node-http-handler'
import { Agent as HttpAgent } from 'node:http'
import { Agent as HttpsAgent } from 'node:https'
import { lookupAllowedAddress } from './endpoint-policy.js'
import { describeTransportFailure } from './storageError.js'
import type { ConnectionCheckResult } from '../shared/schemas/connection-check.js'
import { S3_CONNECT_TIMEOUT_MS, S3_SOCKET_TIMEOUT_MS } from '../storage.js'

// 接続を保存する前に、入力した値で ListBuckets を 1 回試す。Storage の最初の画面
// (バケット一覧) が同じ ListBuckets を呼ぶので、これが通れば少なくとも一覧は開ける。

/** 試す接続の値。鍵は平文で、保存済みの接続なら呼び出し側が復号して渡す。 */
export interface ConnectionCheckTarget {
  endpoint: string
  region: string
  accessKeyId: string
  secretAccessKey: string
  forcePathStyle: boolean
}

interface CheckErrorLike {
  name?: string
  message?: string
  $metadata?: { httpStatusCode?: number }
}

/**
 * 失敗を理由ごとの英語の文にする。upstream の message は認証情報や内部の構成を含みうるので
 * 返さず (storageError.ts と同じ方針)、HTTP の status・S3 のエラー名・Node のエラーコードだけを使う。
 */
export function describeCheckFailure(error: unknown): Extract<ConnectionCheckResult, { ok: false }> {
  const failure = error as CheckErrorLike
  const status = failure.$metadata?.httpStatusCode
  const errorName = failure.name && failure.name !== 'Error' ? ` ${failure.name}` : ''
  if (status === 401 || status === 403) {
    return {
      ok: false,
      reason: 'auth_failed',
      message: `the storage rejected the access key (HTTP ${status}${errorName}); check the access key ID and the secret access key`,
    }
  }
  if (status !== undefined) {
    return { ok: false, reason: 'storage_error', message: `the storage returned HTTP ${status}${errorName} to ListBuckets` }
  }
  const transport = describeTransportFailure(error)
  if (transport) return { ok: false, ...transport }
  // S3 ではない HTTP サーバー (Web の画面など) を指すと、応答を XML として読めずに失敗する。
  if (failure.message?.includes('Deserialization') || failure.message?.includes('Expected closing tag')) {
    return { ok: false, reason: 'storage_error', message: 'the endpoint did not answer like an S3 server; check the endpoint URL' }
  }
  return { ok: false, reason: 'storage_error', message: 'ListBuckets failed' }
}

export async function checkConnection(target: ConnectionCheckTarget): Promise<ConnectionCheckResult> {
  // 確認ごとに作って捨てる。保存済みの接続の keep-alive の agent は共有しない
  // (S3Client.destroy() が agent ごと閉じるため)。名前解決は保存後の接続と同じ検査を通す。
  const client = new S3Client({
    endpoint: target.endpoint,
    region: target.region,
    credentials: { accessKeyId: target.accessKeyId, secretAccessKey: target.secretAccessKey },
    forcePathStyle: target.forcePathStyle,
    // 1 回だけ試す。再試行すると、届かない接続先で待ち時間が倍になるだけ。
    maxAttempts: 1,
    requestHandler: new NodeHttpHandler({
      httpAgent: new HttpAgent({ lookup: lookupAllowedAddress }),
      httpsAgent: new HttpsAgent({ lookup: lookupAllowedAddress }),
      // 保存後の接続 (storage.ts の S3Client) と同じ待ち時間で試す。
      connectionTimeout: S3_CONNECT_TIMEOUT_MS,
      socketTimeout: S3_SOCKET_TIMEOUT_MS,
    }),
  })
  try {
    const page = await client.send(new ListBucketsCommand({}))
    return { ok: true, bucketCount: page.Buckets?.length ?? 0 }
  } catch (error) {
    return describeCheckFailure(error)
  } finally {
    client.destroy()
  }
}
