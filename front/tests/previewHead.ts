import type { PreviewHead } from '../lib/api/preview-client'

/**
 * api.readHead の答え。既定は、上限で切られずに全体を読めたときの答え。
 * 文字列は UTF-8 にする。
 */
export function previewHeadOf(
  content: string | Uint8Array,
  { truncated = false, totalBytes = null }: { truncated?: boolean; totalBytes?: number | null } = {},
): PreviewHead {
  const bytes = typeof content === 'string' ? new TextEncoder().encode(content) : content
  return { bytes, truncated, totalBytes }
}
