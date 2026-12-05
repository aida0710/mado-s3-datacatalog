// Settings のタグの管理が使う決まりと応答: 名前の長さの上限と、割り当ての件数つきのタグの一覧。
import { z } from 'zod'
import { Tag } from './tags.js'

/** タグの名前の長さの上限 (JavaScript の文字列の長さ)。一覧の絞り込みのチップに 1 行で収まる長さ。 */
export const TAG_NAME_MAX_LENGTH = 32

// GET /tags。assignment_count は全接続の割り当ての数。消す前に、使われているタグか判断できるようにする。
export const TagWithUsage = Tag.extend({
  assignment_count: z.number(),
})
export const TagWithUsageList = z.array(TagWithUsage)
