import type { japaneseMessages } from './ja'
import type { InterpolationNames, MessageKey } from './translate'

/** 差し込む値の無い文の項目。項目だけを状態に持ち、あとで translate(key) で文にする誤りの文などに使う。 */
export type PlainMessageKey = {
  [Key in MessageKey]: [InterpolationNames<typeof japaneseMessages[Key]>] extends [never] ? Key : never
}[MessageKey]
