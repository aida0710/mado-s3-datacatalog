// AWS SDK / S3 由来のエラーをHTTP statusへ翻訳する。upstreamの生message、
// canonical request、request IDはcredentialや内部構成を含み得るため返さない。

import { BlockedEndpointError } from './endpoint-policy.js'
import type { ApiErrorCode } from '../shared/api-error-codes.js'

interface SdkErrorLike {
  name?: string
  /** Node のエラーコード (ECONNREFUSED など)。HTTP の応答が届く前に失敗したときに付く。 */
  code?: unknown
  message?: string
  $metadata?: { httpStatusCode?: number; requestId?: string }
  $response?: unknown
}

/** HTTP の応答が届く前の失敗。blocked_endpoint は、名前を解決したアドレスがどれも接続に使えないもの。 */
export interface TransportFailure {
  reason: 'blocked_endpoint' | 'unreachable'
  message: string
}

export interface ExplainedError {
  status: 400 | 403 | 404 | 409 | 500 | 502
  code: ApiErrorCode
  message: string
}

// 接続先が拒否するアドレスを指しているのは、接続設定の問題。直すのは管理者なので、
// 何をすればよいかを伝える。
const BLOCKED_ENDPOINT_MESSAGE =
  "this connection's endpoint points to an address that connections are not allowed to use; fix the endpoint in the connection settings"

// ストレージがキーを受け付けない (403) ときの文。S3 の停止 (storage service error) と見分けがつかないと、
// 管理者は接続設定を直せばよいことに気づけない。S3 のエラーの名前は決まった識別子なので文に入れる。
// AccessDenied はキーが正しくても権限が足りないときにも出るので、キーの誤りとは書かない。
const ACCESS_DENIED_MESSAGES = new Map([
  ['InvalidAccessKeyId',
    "the storage does not recognize this connection's access key ID (InvalidAccessKeyId); check the access key ID in the connection settings"],
  ['SignatureDoesNotMatch',
    "the storage rejected the signature made with this connection's secret access key (SignatureDoesNotMatch); check the secret access key in the connection settings"],
  ['AccessDenied',
    "the storage denied this request (AccessDenied); check that this connection's access key is allowed to access this bucket"],
])
// ストレージが入力を受け付けない (400) うち、送った値を直せば済むと分かるもの。ほかの 400 (署名の地域の誤りなど) は
// 接続設定の問題でありうるので、入力の誤りとは書かずに storage_request_failed のままにする。
const INVALID_INPUT_MESSAGES = new Map([
  ['InvalidBucketName', 'the storage does not accept this bucket name (InvalidBucketName)'],
  ['KeyTooLongError', 'the object key is longer than the storage allows (KeyTooLongError)'],
])
const OTHER_ACCESS_DENIED_MESSAGE =
  "the storage refused this request (HTTP 403); check this connection's access key in the connection settings and the key's permissions on the storage"

/**
 * 名前を解決できない・つながらない・時間内に応答が無いなど、HTTP の応答が届く前の失敗の理由。応答が届いた失敗なら null。
 * 接続の確認 (connection-check.ts) と、一覧・走査・計測の失敗 (explainStorageError) で同じ文にする。
 * 生の message は接続先のアドレスを含むので返さず、Node のエラーコードだけを添える。
 */
export function describeTransportFailure(error: unknown): TransportFailure | null {
  const failure = error as SdkErrorLike
  if (failure.$metadata?.httpStatusCode != null) return null
  if (failure.code === 'EADDRNOTALLOWED') {
    return { reason: 'blocked_endpoint', message: 'the endpoint host resolves only to addresses that connections are not allowed to use' }
  }
  if (failure.code === 'ENOTFOUND' || failure.code === 'EAI_AGAIN') {
    return { reason: 'unreachable', message: `could not resolve the endpoint host (${failure.code})` }
  }
  // 応答を待つ間に切れた (ECONNRESET) ときは、SDK が name を TimeoutError にしてコードも付けるので、コードを先に見る。
  if (typeof failure.code === 'string') return { reason: 'unreachable', message: `could not connect to the endpoint (${failure.code})` }
  if (failure.name === 'TimeoutError') return { reason: 'unreachable', message: 'the endpoint did not respond in time' }
  return null
}

// 我々が返す status。upstream の失敗は 502 に寄せる (404 だけは素通し) —
// クライアントから見て「mado の不具合」と「ストレージ側の応答」を
// 取り違えないようにするため。403 も 502 にする: 403 で返すと mado 自身が断ったように読める。
function mapStatus(upstream: number | undefined): ExplainedError['status'] {
  if (upstream === 404) return 404
  if (upstream != null && upstream >= 500) return 502
  if (upstream === 403) return 502
  return 500
}

export function explainStorageError(e: unknown): ExplainedError | null {
  if (e instanceof BlockedEndpointError) return { status: 409, code: 'blocked_endpoint', message: BLOCKED_ENDPOINT_MESSAGE }
  const err = e as SdkErrorLike
  const upstream = err.$metadata?.httpStatusCode
  // SDK は応答が届く前の失敗にも $metadata (試行の回数) を付ける。$metadata で見分けるのは、
  // DB への接続の失敗など、ストレージと関係の無い ECONNREFUSED を 502 にしないため。
  const transport = err.$metadata != null && upstream == null ? describeTransportFailure(err) : null
  if (transport?.reason === 'blocked_endpoint') return { status: 409, code: 'blocked_endpoint', message: BLOCKED_ENDPOINT_MESSAGE }
  // 接続先に届かないのはストレージ側か経路の問題で、mado の不具合ではない。少し待てば直ることもある。
  if (transport) return { status: 502, code: 'storage_unavailable', message: transport.message }
  // XML パースに失敗した場合、SDK はパーサの例外文をそのまま message に
  // 入れてくる ($metadata が付かないこともある)。それも S3 由来として扱う。
  const parseFailed =
    err.message?.includes('Deserialization') === true ||
    err.message?.includes('Expected closing tag') === true

  // S3 関連エラーに見えない (ただの内部エラー等) → 呼び出し元の判断に委ねる。
  if (upstream == null && err.$response == null && !parseFailed && !err.name?.startsWith('S3')) {
    return null
  }

  const invalidInputMessage = upstream === 400 ? INVALID_INPUT_MESSAGES.get(err.name ?? '') : undefined
  if (invalidInputMessage) return { status: 400, code: 'invalid_request', message: invalidInputMessage }
  const status = mapStatus(upstream)
  if (upstream === 403) {
    const message = ACCESS_DENIED_MESSAGES.get(err.name ?? '') ?? OTHER_ACCESS_DENIED_MESSAGE
    return { status, code: 'storage_access_denied', message }
  }
  // バケットが無いのは、URL の打ち間違いか消されたバケット。オブジェクトが無いのとは直し方が違うので分ける。
  if (status === 404 && err.name === 'NoSuchBucket') return { status, code: 'bucket_not_found', message: 'bucket not found' }
  if (status === 404) return { status, code: 'not_found', message: 'storage object not found' }
  if (status === 502) return { status, code: 'storage_unavailable', message: 'storage service error' }
  return { status, code: 'storage_request_failed', message: 'storage request failed' }
}
