// README の全文検索で、一致した所を結果に添える抜粋。
//
// DB からは一致の前後を README_SEARCH_EXCERPT_MARGIN 文字ずつ切り出したもの (excerpt) を受け取り、
// ここで一致した行だけに絞る。本文を丸ごと API へ運ぶと、ヒットの数だけ大きな README を読むことになるため。

/** 一致した行の中で、一致の前後に残す文字数。抜粋を 1 行に収め、どの文に一致したか読める長さ。 */
const SNIPPET_CONTEXT_CHARS = 60

/**
 * DB で一致の前後に切り出す文字数。SNIPPET_CONTEXT_CHARS より広く取り、一致した行の端 (改行) を
 * 見つけられるようにする。行が長くて改行が見つからないときは、前後を SNIPPET_CONTEXT_CHARS で切る。
 */
export const README_SEARCH_EXCERPT_MARGIN = SNIPPET_CONTEXT_CHARS * 4

const ELLIPSIS = '…'

export interface ReadmeSearchSnippet {
  /** 一致した行の抜粋。行の途中で切ったところには … を付ける。 */
  text: string
  /** text の中で一致した所の位置と長さ (JavaScript の文字列の添字)。見つからなければ長さ 0。 */
  match_start: number
  match_length: number
}

/** LIKE の中で % _ \ を文字として扱うためのエスケープ (ESCAPE '\' と組で使う)。 */
export function escapeLikePattern(text: string): string {
  return text.replace(/[\\%_]/g, character => `\\${character}`)
}

/**
 * excerpt の中で query に (大文字・小文字を区別せずに) 一致した最初の所を含む行を、前後
 * SNIPPET_CONTEXT_CHARS 文字で切って返す。DB の ILIKE とは大文字・小文字の扱いがわずかに
 * 違いうるので、ここで見つからないときは excerpt の頭の行を強調なしで返す。
 */
export function readmeSearchSnippet(excerpt: string, query: string): ReadmeSearchSnippet {
  const match = new RegExp(escapeRegExp(query), 'iu').exec(excerpt)
  const matchStart = match?.index ?? 0
  const matchLength = match?.[0].length ?? 0
  const lineStart = excerpt.lastIndexOf('\n', matchStart - 1) + 1
  const lineEndIndex = excerpt.indexOf('\n', matchStart + matchLength)
  const lineEnd = lineEndIndex === -1 ? excerpt.length : lineEndIndex
  const from = Math.max(lineStart, matchStart - SNIPPET_CONTEXT_CHARS)
  const to = Math.min(lineEnd, matchStart + matchLength + SNIPPET_CONTEXT_CHARS)
  const head = from > lineStart ? ELLIPSIS : ''
  const tail = to < lineEnd ? ELLIPSIS : ''
  return {
    text: head + excerpt.slice(from, to) + tail,
    match_start: head.length + matchStart - from,
    match_length: matchLength,
  }
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}
