import { isApiError } from '@mado/design-system/http'

/** 一覧の取得の失敗。表示する文 (API の文か、画面側の失敗の文) と、表示を分けるための code・status。 */
export interface ListingFailure {
  message: string
  code: string | undefined
  /** HTTP の status。API に届かなかったときは 0。 */
  status: number
}

export function toListingFailure(failure: unknown): ListingFailure {
  if (isApiError(failure)) return { message: failure.message, code: failure.code, status: failure.status }
  return { message: failure instanceof Error ? failure.message : String(failure), code: undefined, status: 0 }
}

// この場所 (バケット・ディレクトリ) を開けない失敗。バケットが無い、ストレージがキーを受け付けない、
// 接続先が許されないアドレスを指している、のどれも README・検索・一覧が同じ理由で失敗し、
// 再試行や検索では直らない。部品ごとに同じ文を並べず、1 か所にまとめて出すために見分ける。
const LOCATION_UNAVAILABLE_CODES = new Set(['bucket_not_found', 'storage_access_denied', 'blocked_endpoint'])

export function isLocationUnavailable(failure: ListingFailure): boolean {
  return failure.code !== undefined && LOCATION_UNAVAILABLE_CODES.has(failure.code)
}

/** 再試行で直りうるのは、サーバー側 (5xx) と通信 (0) の失敗だけ。4xx は送り直しても同じ答えになる。 */
export function isRetryable(failure: ListingFailure): boolean {
  return failure.status === 0 || failure.status >= 500
}
