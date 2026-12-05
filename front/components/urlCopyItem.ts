import { decodePathForDisplay } from '../lib/route'
import type { MenuItem } from './ActionMenu'

/**
 * URL (Web URL・生データの URL) をコピーするメニューの項目。URL は日本語などのファイル名をパーセント符号に
 * しているので、メニューに見せる文字だけ読める形に戻す。コピーする値は、送った先でそのまま開けるよう符号のまま。
 * S3 URL はキーを符号にせず持つので、これを通さない (キーに % を含むと別の名前に見えてしまう)。
 */
export function urlCopyItem({ label, url }: { label: string; url: string }): MenuItem {
  return { kind: 'copy', label, value: url, display: decodePathForDisplay(url) }
}
