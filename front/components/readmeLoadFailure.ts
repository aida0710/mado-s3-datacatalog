import { isLocationUnavailable, isRetryable, toListingFailure } from './storage/listingFailure'

// README の読み込みの失敗の見分け方。README の欄 (ReadmeView) と編集の画面 (ReadmeEditPage) で同じに扱う。

/**
 * 「再試行」を出してよいか。送り直して直りうるのは、サーバー側 (5xx) と通信 (0) の失敗だけ。
 * バケットが無い・キーが通らない・許されない接続先は、送り直しでは直らない (接続の設定を直す)。
 */
export function canRetryReadmeLoad(error: unknown): boolean {
  const failure = toListingFailure(error)
  return isRetryable(failure) && !isLocationUnavailable(failure)
}

/**
 * この場所そのものを開けない失敗か。一覧も同じ理由で失敗し、StorageBucket がその理由を 1 か所に出すので、
 * README の欄では同じ文を重ねて出さない。
 */
export function isReadmeLocationUnavailable(error: unknown): boolean {
  return isLocationUnavailable(toListingFailure(error))
}
