// 日付・時刻を選ぶ入力欄の type。
const TEMPORAL_INPUT_TYPES = new Set(['date', 'datetime-local', 'month', 'time', 'week'])

/**
 * 日付・時刻の欄で押した Esc か。
 *
 * Chromium は、この欄で押した Esc 1 回で、<dialog> に close request を 2 回送る。1 回目の cancel を止めても
 * 2 回目は止められず (cancelable が false)、閉じる前に確かめるダイアログでも閉じてしまう。呼び出し側は
 * この keydown を止めて close request にさせず、ほかの閉じ方と同じ処理で閉じる。
 */
export function isTemporalInputEscape(event: { key: string; target: EventTarget }): boolean {
  return event.key === 'Escape' && event.target instanceof HTMLInputElement && TEMPORAL_INPUT_TYPES.has(event.target.type)
}
