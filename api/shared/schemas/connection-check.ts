// 接続の確認 (`POST /api/internal/connections/check`) の応答。保存前の値で ListBuckets を 1 回試した結果。
import { z } from 'zod'

/**
 * 確認できなかった理由の名前。文 (`message`) は人が読む英語で、画面はそのまま出す。
 * - auth_failed: ストレージがキーを拒んだ (401・403)
 * - unreachable: エンドポイントに届かなかった (名前解決・接続・TLS・時間切れ)
 * - blocked_endpoint: 接続に使えないアドレス (loopback など) を指している
 * - storage_error: 届いたが ListBuckets が失敗した、または S3 の応答でなかった
 */
export const ConnectionCheckFailureReason = z.enum(['auth_failed', 'unreachable', 'blocked_endpoint', 'storage_error'])
export type ConnectionCheckFailureReason = z.infer<typeof ConnectionCheckFailureReason>

export const ConnectionCheckResult = z.discriminatedUnion('ok', [
  z.object({ ok: z.literal(true), bucketCount: z.number().int().nonnegative() }),
  z.object({ ok: z.literal(false), reason: ConnectionCheckFailureReason, message: z.string() }),
])
export type ConnectionCheckResult = z.infer<typeof ConnectionCheckResult>
