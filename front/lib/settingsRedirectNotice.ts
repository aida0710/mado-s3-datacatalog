import { z } from 'zod'

/**
 * 開こうとした Settings の画面を開けず、Account へ移したときに、画面の移動 (location.state) で渡す知らせ。
 * Account はこれを見て、なぜ移ったのかを出す。黙って移すと、権限が無いことに気づけない。
 */
export const SettingsRedirectNotice = z.object({ redirectedFrom: z.literal('access') })
export type SettingsRedirectNotice = z.infer<typeof SettingsRedirectNotice>

/** location.state から知らせを読む。ほかの画面から来たときなど、形が違えば null。 */
export function readSettingsRedirectNotice(locationState: unknown): SettingsRedirectNotice | null {
  const parsed = SettingsRedirectNotice.safeParse(locationState)
  return parsed.success ? parsed.data : null
}
