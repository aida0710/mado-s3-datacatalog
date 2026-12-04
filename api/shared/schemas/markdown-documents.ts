// ディレクトリごとの README の応答: 本文、保存の結果、編集履歴、全文検索。
import { z } from 'zod'

// has_history: この接続でこの場所の README の編集履歴があるか。README を消したあとも残る。
export const ReadmeAbsent = z.object({ exists: z.literal(false), has_history: z.boolean() })
export const ReadmePresent = z.object({
  exists: z.literal(true),
  body: z.string(),
  last_editor: z.string().nullable(),
  last_edited_at: z.string().nullable(),
  size_bytes: z.number(),
  has_history: z.boolean(),
})
export const Readme = z.union([ReadmeAbsent, ReadmePresent])

export const PutReadmeOk = z.object({
  ok: z.literal(true),
  meta_stale: z.boolean().optional(),
  size_bytes: z.number(),
})

// 編集履歴の一覧 1 件。body は重いので含めず、選択時だけ取りに行く。
export const HistoryListItem = z.object({
  id: z.number(),
  editor: z.string(),
  edited_at: z.string(),
  size_bytes: z.number(),
})
export type HistoryListItem = z.infer<typeof HistoryListItem>

// README 編集履歴 (一覧)
export const ReadmeHistoryList = z.object({
  versions: z.array(HistoryListItem),
})

// 1 件の履歴 (body 含む)
export const ReadmeHistoryVersion = z.object({
  id: z.number(),
  bucket: z.string(),
  prefix: z.string(),
  body: z.string(),
  editor: z.string(),
  edited_at: z.string(),
  size_bytes: z.number(),
})

// 接続内 README 全文検索
// snippet: 一致した行の抜粋。match_start と match_length は text の中の一致した所 (JavaScript の文字列の添字)。
export const ReadmeSearchSnippet = z.object({
  text: z.string(),
  match_start: z.number(),
  match_length: z.number(),
})
export const ReadmeSearchHit = z.object({
  bucket: z.string(),
  prefix: z.string(),
  editor: z.string(),
  edited_at: z.string(),
  size_bytes: z.number(),
  snippet: ReadmeSearchSnippet,
})
export const ReadmeSearchResult = z.object({
  hits: z.array(ReadmeSearchHit),
})
