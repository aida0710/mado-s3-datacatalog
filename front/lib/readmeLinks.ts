// README に入れる、同じバケットのファイル・ディレクトリへの Markdown のリンク。
//
// README はディレクトリの URL (末尾が /) に表示されるので、相対リンクにするとブラウザが
// 今見ている接続・バケット・ディレクトリを基準に解決する。接続 ID を書き込まないので、
// 同じバケットを別の接続 (読み取り専用の接続など) で見ても接続が切り替わらず、
// 接続を作り直して ID が変わってもリンクが切れない。ファイルは StorageBucket が
// 親ディレクトリの ?preview= へ振り替える。

/**
 * README があるディレクトリ (readmePrefix: '' か '/' 終わり) から、同じバケットの targetKey
 * (ディレクトリなら '/' 終わり) への相対 URL。パスの区切りごとにエンコードする。
 */
export function readmeRelativeHref(readmePrefix: string, targetKey: string): string {
  const fromSegments = readmePrefix.split('/').filter(Boolean)
  const isDirectory = targetKey.endsWith('/')
  const targetSegments = targetKey.split('/').filter(Boolean)
  let common = 0
  // 対象の最後の区切りは名前そのものなので、共通の親としては数えない。
  while (
    common < fromSegments.length
    && common < targetSegments.length - 1
    && fromSegments[common] === targetSegments[common]
  ) common++
  const up = fromSegments.length - common
  const down = targetSegments.slice(common).map(encodeLinkSegment).join('/')
  return (up === 0 ? './' : '../'.repeat(up)) + down + (isDirectory ? '/' : '')
}

// encodeURIComponent は丸括弧を残す。Markdown のリンク先で括弧の対がずれると、
// そこでリンクが終わってしまうので、括弧もエンコードする。
function encodeLinkSegment(segment: string): string {
  return encodeURIComponent(segment).replace(/\(/g, '%28').replace(/\)/g, '%29')
}

/** `[label](href)`。リンクの文字の中の [ ] \ は、Markdown の記号として読まれないようエスケープする。 */
export function markdownLink(label: string, href: string): string {
  return `[${label.replace(/[\\[\]]/g, match => `\\${match}`)}](${href})`
}

/**
 * カーソルの位置に入れる文字列。行頭なら箇条書きの 1 行にして改行まで入れる。
 * 続けて挿入しても、表示で 1 行につながらないようにするため。
 */
export function linkInsertionText(link: string, cursorAtLineStart: boolean): string {
  return cursorAtLineStart ? `- ${link}\n` : link
}
