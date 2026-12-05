// 複数コンポーネントで共有する表示フォーマッター。表示言語は i18n のストアから読む。

import { formatBytes, formatRelativeTime } from '@mado/design-system/format'
import { getIntlLocale, getLocale } from '../i18n/locale'
import { translate } from '../i18n/translate'

/** バイト数を「1.5 MiB」の形にする (デザインシステムの formatBytes。1024 で割るので 2 進の単位)。 */
export function fmtSize(bytes: number): string {
  return formatBytes(bytes, getIntlLocale())
}

// 前回の計測からの増減。「+1.5 GiB (+3.2%)」。前回が 0 バイトなら率は出さない。
export function fmtCapacityDelta({ current, previous }: { current: number; previous: number }): string {
  const delta = current - previous
  const sign = delta >= 0 ? '+' : '−'
  const rate = previous > 0 ? delta / previous * 100 : null
  const rateText = rate == null ? '' : ` (${rate >= 0 ? '+' : ''}${rate.toFixed(1)}%)`
  return `${sign}${fmtSize(Math.abs(delta))}${rateText}`
}

/** 件数・個数を、表示言語の桁区切りで書く。 */
export function fmtCount(n: number): string {
  return n.toLocaleString(getIntlLocale())
}

// 見積もりの金額 (spec: 2026-08-22-transfer-estimate-design.md)。
//
// 桁を合わせるのが目的の数字なので、大きい額ほど小数を落とす。
// $1,043.27 の下 2 桁には意味が無く、むしろ精度があるように見えてしまう。
export function fmtUsd(n: number): string {
  if (n === 0) return '$0'
  if (n < 0.01) return '<$0.01'
  if (n < 100) return `$${n.toFixed(2)}`
  return `$${fmtCount(Math.round(n))}`
}

// 単価 (/GB など)。桁そのものが情報なので、小さい額も丸めずに 4 桁まで出す ($0.0220 ではなく $0.022)。
export function fmtUnitPriceUsd(n: number): string {
  if (n >= 1) return `$${n.toFixed(2)}`
  return `$${Number(n.toFixed(4))}`
}

/** 所要時間の単位。上振れ側の大きさで決め、両端で単位を揃える。 */
function durationUnit(sec: number): { div: number; message: 'format.seconds' | 'format.minutes' | 'format.hours' | 'format.days' } {
  if (sec < 90) return { div: 1, message: 'format.seconds' }
  if (sec < 90 * 60) return { div: 60, message: 'format.minutes' }
  if (sec < 48 * 3600) return { div: 3600, message: 'format.hours' }
  return { div: 86400, message: 'format.days' }
}

function fmtDurationNum(v: number): string {
  return v < 10 ? String(Math.round(v * 10) / 10) : String(Math.round(v))
}

// 所要時間はレンジで出す。単一の数字は外れたときに機能全体の信用を落とすので、
// 楽観と悲観の幅をそのまま見せる。両端が同じ表示に丸まったら 1 つだけ出す。
export function fmtDurationRange(optimisticSec: number, pessimisticSec: number): string {
  const { div, message } = durationUnit(Math.max(optimisticSec, pessimisticSec))
  const a = fmtDurationNum(optimisticSec / div)
  const b = fmtDurationNum(pessimisticSec / div)
  // 数と単位の間を空けるかは言語ごとの文に任せる (日本語は「3〜5分」、英語は「3–5 minutes」)。
  if (a === b) return translate(message, { value0: a, count: Number(a) })
  const separator = getLocale() === 'en' ? '–' : '〜'
  return translate(message, { value0: `${a}${separator}${b}` })
}

// プレビュー対象を人が読める 1 本の文字列にする。単体ファイルは s3://バケット/キー、
// tar 内エントリは「s3://バケット/アーカイブ › エントリ名」。
// 画面上は basename しか出さない (幅が足りない) ので、これは title 属性と
// クリップボードにだけ載る「省略しないフルパス」の唯一の出所。別のバケットの同じキーを
// 取り違えないよう、バケットまで含める。
export function fullEntryLabel({ bucket, key, entryPath }: { bucket: string; key: string; entryPath?: string }): string {
  const objectUrl = `s3://${bucket}/${key}`
  return entryPath != null ? `${objectUrl} › ${entryPath}` : objectUrl
}

// パスの末尾 (ファイル名)。区切りが無ければ入力そのもの。
export function basename(path: string): string {
  return path.split('/').pop() || path
}

// 日時は表示言語によらず ISO 8601 と同じ並び (2026-09-18 03:40) で書く。言語ごとの書き方
// (2026/9/18 3:40 や 09/18/2026, 03:40) に任せると、同じ画面の中や日本語と英語の画面で形がばらつき、
// 同じ日かどうかを読み替える手間がかかるため。時刻はブラウザの時間帯で出す (toISOString の UTC ではない)。
interface LocalDateTimeParts {
  /** 2026-09-18 */
  date: string
  /** 09-18 */
  monthDay: string
  /** 03:40 */
  time: string
  /** 07 */
  seconds: string
}

function twoDigits(n: number): string {
  return String(n).padStart(2, '0')
}

function localDateTimeParts(d: Date): LocalDateTimeParts {
  const monthDay = `${twoDigits(d.getMonth() + 1)}-${twoDigits(d.getDate())}`
  return {
    date: `${d.getFullYear()}-${monthDay}`,
    monthDay,
    time: `${twoDigits(d.getHours())}:${twoDigits(d.getMinutes())}`,
    seconds: twoDigits(d.getSeconds()),
  }
}

/** 解釈できない値は、文字列ならそのまま、それ以外は空文字にする (画面に Invalid Date を出さない)。 */
function formatValidDate(value: string | number | Date, format: (parts: LocalDateTimeParts) => string): string {
  const d = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(d.getTime())) return typeof value === 'string' ? value : ''
  return format(localDateTimeParts(d))
}

/** 年月日と時分 (2026-09-18 03:40)。一覧・履歴・次回の予定など、日時を出すときはこれを使う。 */
export function fmtDateTime(value: string | number | Date): string {
  return formatValidDate(value, ({ date, time }) => `${date} ${time}`)
}

/** 月日 (09-18)。グラフの目盛りのように、年の分かる狭い場所で日付だけを出すときに使う。 */
export function fmtMonthDay(value: string | number | Date): string {
  return formatValidDate(value, ({ monthDay }) => monthDay)
}

/** 時分 (03:40)。グラフの目盛りのように、日の分かる狭い場所で時刻だけを出すときに使う。 */
export function fmtTime(value: string | number | Date): string {
  return formatValidDate(value, ({ time }) => time)
}

/** 秒まで含めた日時 (2026-09-18 03:40:07)。fmtDateTime と同じ形に秒を足す。同じ分に並ぶ記録の前後を見分けたいときに使う。 */
export function fmtDateTimeWithSeconds(value: string | number | Date): string {
  return formatValidDate(value, ({ date, time, seconds }) => `${date} ${time}:${seconds}`)
}

// 一覧ヘッダ上の CacheBanner などで使う。「2026-08-18 16:14(2時間前)」のように
// 絶対時刻と相対時刻を併記する。絶対時刻だけだと「古いのか」が瞬時に分からず、
// 相対時刻だけだと正確な時点が分からないので両方出す。
//
// now を引数に取るのはテストのため。呼び出し側は省略してよい。
export interface CacheAgeOptions {
  /** 日付を省いて狭い場所に収める。同日なら HH:mm、日跨ぎなら MM-DD HH:mm。 */
  compact?: boolean
}

export function fmtCacheAge(d: Date, now: Date = new Date(), opts: CacheAgeOptions = {}): string {
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()

  // compact でも日を跨いだら日付を出す。時刻だけでは「昨日の 22:13」と
  // 区別が付かず、古いデータを新しいと誤読させてしまう。
  const { monthDay, time } = localDateTimeParts(d)
  const abs = opts.compact
    ? (sameDay ? time : `${monthDay} ${time}`)
    : fmtDateTime(d)

  // 経過時間はデザインシステムの formatRelativeTime (「5 分前」「昨日」など)。
  const rel = formatRelativeTime(d, { intlLocale: getIntlLocale(), now: now.getTime() })
  return translate('format.timeWithRelative', { value0: abs, value1: rel })
}


// .json (単一ドキュメント) だけプリティプリントする。.jsonl / .ndjson は
// 1 行 1 JSON 値の形式なのでそのまま返す。整形できない (不正な JSON) ときも
// そのまま返し、プレビューが空にならないようにする。
//
// これは表示上の整形であって、プレビューの描画先を決める分岐ではない
// (種別は中身のスニッフで決める。front/lib/textSniff.ts を参照)。
export function prettyPrintJson(name: string, text: string): string {
  const lower = name.toLowerCase()
  // .jsonl / .ndjson は末尾 5 文字が "jsonl" で ".json" と一致しないため、
  // .json だけを見る 1 条件で両方とも自然に弾ける (2 つめの endsWith('.jsonl') は不要)。
  if (!lower.endsWith('.json')) return text
  try {
    return JSON.stringify(JSON.parse(text), null, 2)
  } catch {
    return text
  }
}
