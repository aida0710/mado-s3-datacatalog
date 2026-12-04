import { isLocationUnavailable, isRetryable, toListingFailure } from './storage/listingFailure'

/**
 * README の読み込みに失敗したとき、「再試行」を出してよいか。README の欄 (ReadmeView) と編集の画面 (ReadmeEditPage) で同じに扱う。
 * 送り直して直りうるのは、サーバー側 (5xx) と通信 (0) の失敗だけ。
 * バケットが無い・キーが通らない・許されない接続先は、送り直しでは直らない (接続の設定を直す)。
 */
export function canRetryReadmeLoad(error: unknown): boolean {
  const failure = toListingFailure(error)
  return isRetryable(failure) && !isLocationUnavailable(failure)
}
