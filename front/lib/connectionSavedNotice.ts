import { z } from 'zod'

/**
 * 接続を保存して一覧へ戻るときに、画面の移動 (location.state) で渡す知らせ。
 * 一覧はこれを見て「追加しました」を出し、その行を目立たせる。
 */
export const ConnectionSavedNotice = z.object({
  kind: z.enum(['created', 'updated']),
  connectionId: z.string(),
  name: z.string(),
})
export type ConnectionSavedNotice = z.infer<typeof ConnectionSavedNotice>

/** location.state から知らせを読む。ほかの画面から来たときなど、形が違えば null。 */
export function readConnectionSavedNotice(locationState: unknown): ConnectionSavedNotice | null {
  const parsed = ConnectionSavedNotice.safeParse(locationState)
  return parsed.success ? parsed.data : null
}
