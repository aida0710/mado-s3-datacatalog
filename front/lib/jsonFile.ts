// JSON ファイルの書き出し / 読み込み。接続とタグのインポート / エクスポートで共用する。

import { translate } from '../i18n/translate'

// data URL ではなく Blob + createObjectURL を使う。JSON が大きくなったとき
// data URL は URL 長の上限に当たることがあるため。
export function downloadJson(filename: string, data: unknown): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  // click() が終わってもブラウザが読み終わるまで少し猶予がいる。
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export async function readJsonFile(file: File): Promise<unknown> {
  const text = await file.text()
  try {
    return JSON.parse(text) as unknown
  } catch {
    throw new Error(translate('jsonFile.couldNotParseAsJson'))
  }
}

// インポート結果のまとめ。「何件入って何件飛ばしたか」を必ず出すため、
// 呼び出し側で個別に数えずに済むようにこの形に揃える。
export interface ImportSummary {
  added: number
  /** 既に存在していて何もしなかった件数。 */
  skipped: number
  /** 置き換えモードで、ファイルに無いので消した件数。 */
  removed?: number
  /** 失敗した項目のメッセージ (先頭数件だけ見せる想定)。 */
  failed: string[]
}

/** 取り込めなかった 1 件を「名前: 理由」の形で書く。ImportSummary.failed に入れる。 */
export function describeImportFailure(label: string, error: unknown): string {
  return `${label}: ${error instanceof Error ? error.message : String(error)}`
}

export function summaryText(s: ImportSummary): string {
  const parts = [translate('jsonFile.added', { value0: s.added }), translate('jsonFile.skipped', { value0: s.skipped })]
  if (s.removed) parts.push(translate('jsonFile.deleted', { value0: s.removed }))
  if (s.failed.length > 0) parts.push(translate('jsonFile.failed', { value0: s.failed.length }))
  return parts.join(' / ')
}

/** 取り込む前に見せる、取り込み方法ごとの行き先。名前の一覧で持ち、件数と一緒に名前も出せるようにする。 */
export interface ImportPreview {
  added: string[]
  skipped: string[]
  /** 置き換えで、ファイルに無いので消すもの。 */
  removed: string[]
}
export type ImportPreviews = Record<ImportMode, ImportPreview> & {
  /**
   * ファイルの中身が足りず取り込めないもの。「名前: 理由」の形。ファイルの中身だけで決まり、取り込み方法に
   * よらないので、方法ごとには持たない (ダイアログでも 1 か所にだけ出す)。
   */
  rejected: string[]
}

/** 取り込みの結果。件数のまとめか、取り込めなかった理由。 */
export type ImportResult =
  | { kind: 'summary'; summary: ImportSummary }
  | { kind: 'error'; message: string }

// 取り込み方法。
// - append:  ファイルにあるものを足すだけ。既存は触らない
// - replace: ファイルの内容に同期する。ファイルに無い既存は消す。
//            「全消し → 入れ直し」ではないので、両方にあるものは
//            id や作成者を保ったまま残る
export type ImportMode = 'append' | 'replace'
