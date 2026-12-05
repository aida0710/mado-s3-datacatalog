import { describe, expect, it } from 'vitest'
import { setLocale } from '../i18n/locale'
import { fmtCacheAge, fmtDateTime, fmtDateTimeWithSeconds, fmtDurationRange, fmtMonthDay, fmtSize, fmtTime, fmtUsd, prettyPrintJson } from './format'

describe('prettyPrintJson', () => {
  it('.json は minify されていても整形する', () => {
    expect(prettyPrintJson('a.json', '{"a":1,"b":2}')).toBe('{\n  "a": 1,\n  "b": 2\n}')
  })

  it('.jsonl / .ndjson は 1 行 1 JSON 値なので整形しない', () => {
    expect(prettyPrintJson('a.jsonl', '{"a":1}\n{"b":2}')).toBe('{"a":1}\n{"b":2}')
    expect(prettyPrintJson('a.ndjson', '{"a":1}\n{"b":2}')).toBe('{"a":1}\n{"b":2}')
  })

  it('不正な JSON はそのまま返す', () => {
    expect(prettyPrintJson('bad.json', '{oops not json')).toBe('{oops not json')
  })

  it('json 以外の拡張子はそのまま返す', () => {
    expect(prettyPrintJson('a.txt', '{"a":1}')).toBe('{"a":1}')
    expect(prettyPrintJson('README', 'hello')).toBe('hello')
  })

  it('拡張子の大小文字を問わない', () => {
    expect(prettyPrintJson('A.JSON', '{"a":1}')).toBe('{\n  "a": 1\n}')
  })
})

describe('fmtCacheAge', () => {
  const NOW = new Date('2026-08-18T16:14:00+09:00')

  it('絶対時刻は YYYY-MM-DD HH:mm', () => {
    expect(fmtCacheAge(NOW, NOW)).toMatch(/^2026-08-18 16:14\(/)
  })

  // 経過時間はデザインシステムの formatRelativeTime (Intl.RelativeTimeFormat、numeric: 'auto')。
  it('1 分未満は「今」', () => {
    const d = new Date(NOW.getTime() - 30_000)
    expect(fmtCacheAge(d, NOW)).toContain('(今)')
  })

  it('60 分未満は n分前', () => {
    const d = new Date(NOW.getTime() - 5 * 60_000)
    expect(fmtCacheAge(d, NOW)).toContain('(5分前)')
  })

  it('24 時間未満は n時間前', () => {
    const d = new Date(NOW.getTime() - 2 * 60 * 60_000)
    expect(fmtCacheAge(d, NOW)).toContain('(2時間前)')
  })

  it('24 時間以上は n日前、1 日は「昨日」', () => {
    expect(fmtCacheAge(new Date(NOW.getTime() - 3 * 24 * 60 * 60_000), NOW)).toContain('(3日前)')
    expect(fmtCacheAge(new Date(NOW.getTime() - 24 * 60 * 60_000), NOW)).toContain('(昨日)')
  })

  it('境界: ちょうど 60 分は 1時間前', () => {
    const d = new Date(NOW.getTime() - 60 * 60_000)
    expect(fmtCacheAge(d, NOW)).toContain('(1時間前)')
  })
})

describe('fmtCacheAge — compact', () => {
  const NOW = new Date('2026-08-18T16:14:00+09:00')

  it('同日なら日付を落として HH:mm(相対) にする', () => {
    const d = new Date(NOW.getTime() - 5 * 60_000)
    expect(fmtCacheAge(d, NOW, { compact: true })).toBe('16:09(5分前)')
  })

  it('日を跨いだら MM-DD を足す (時刻だけでは曖昧になるため)', () => {
    const d = new Date('2026-08-16T22:13:00+09:00')
    // 8/16 22:13 → 8/18 16:14 は 41 時間 = 1日前 (24 時間単位の切り捨て) なので「昨日」
    expect(fmtCacheAge(d, NOW, { compact: true })).toBe('08-16 22:13(昨日)')
  })

  it('compact でない既定は年から出す', () => {
    expect(fmtCacheAge(NOW, NOW)).toBe('2026-08-18 16:14(今)')
  })

  it('英語でも絶対時刻は同じ形で、相対時刻は括弧に入れる', () => {
    setLocale('en')
    expect(fmtCacheAge(new Date(NOW.getTime() - 5 * 60_000), NOW)).toBe('2026-08-18 16:09 (5 minutes ago)')
  })
})

describe('fmtSize', () => {
  // 1024 で割るので 2 進の単位 (デザインシステムの formatBytes)。走査で 774 TiB のような値も扱う。
  it('1024 ごとに KiB・MiB・GiB・TiB・PiB へ上げ、小数 1 桁で出す', () => {
    expect(fmtSize(512)).toBe('512 B')
    expect(fmtSize(1024)).toBe('1.0 KiB')
    expect(fmtSize(1024 ** 3)).toBe('1.0 GiB')
    expect(fmtSize(851893405098712)).toBe('774.8 TiB')
    expect(fmtSize(1024 ** 5)).toBe('1.0 PiB')
  })
})

describe('fmtUsd', () => {
  it('0 は $0', () => {
    expect(fmtUsd(0)).toBe('$0')
  })

  it('1 セント未満は潰さずに「小さい」と言う', () => {
    // $0.00 と出すと無料に見えてしまう。
    expect(fmtUsd(0.004)).toBe('<$0.01')
  })

  it('$100 未満はセントまで', () => {
    expect(fmtUsd(0.5)).toBe('$0.50')
    expect(fmtUsd(65.4321)).toBe('$65.43')
  })

  it('$100 以上は丸めて桁区切り', () => {
    // 下 2 桁には意味が無く、あると精度があるように見えてしまう。
    expect(fmtUsd(1043.27)).toBe('$1,043')
    expect(fmtUsd(3890.5)).toBe('$3,891')
  })
})

describe('fmtDurationRange', () => {
  it('90 秒未満は秒', () => {
    expect(fmtDurationRange(30, 45)).toBe('30〜45秒')
  })

  it('90 分未満は分', () => {
    expect(fmtDurationRange(600, 900)).toBe('10〜15分')
  })

  it('48 時間未満は時間', () => {
    expect(fmtDurationRange(3600 * 13, 3600 * 20)).toBe('13〜20時間')
  })

  it('それ以上は日', () => {
    expect(fmtDurationRange(86400 * 3, 86400 * 4.5)).toBe('3〜4.5日')
  })

  it('単位は上振れ側で決め、両端で揃える', () => {
    // 楽観が分、悲観が時間でも「0.9〜1.5時間」と揃える。
    expect(fmtDurationRange(3300, 5400)).toBe('0.9〜1.5時間')
  })

  it('両端が同じに丸まったら 1 つだけ出す', () => {
    expect(fmtDurationRange(200, 200)).toBe('3.3分')
  })

  it('英語では数と単位の間を空け、1 のときだけ単数にする', () => {
    setLocale('en')
    expect(fmtDurationRange(600, 900)).toBe('10–15 minutes')
    expect(fmtDurationRange(1, 1)).toBe('1 second')
    expect(fmtDurationRange(3600 * 30, 3600 * 30)).toBe('30 hours')
  })
})

describe('fmtDateTime', () => {
  it('年月日と時分を YYYY-MM-DD HH:mm で、月日・時分を 2 桁にして出す', () => {
    expect(fmtDateTime(new Date(2026, 8, 18, 3, 5))).toBe('2026-09-18 03:05')
    expect(fmtDateTime('2026-09-18T03:05:00')).toBe('2026-09-18 03:05')
    expect(fmtDateTime(new Date(2026, 8, 18, 3, 5).getTime())).toBe('2026-09-18 03:05')
  })

  it('UTC の日付ではなく、ブラウザの時間帯の日付を出す', () => {
    // CI もこのマシンも TZ=Asia/Tokyo で動かす。UTC で 12-04 の 23:30 は、日本時間では 12-05 08:30。
    expect(fmtDateTime('2026-12-04T23:30:00Z')).toBe('2026-12-05 08:30')
  })

  it('英語の画面でも同じ形で出す', () => {
    setLocale('en')
    expect(fmtDateTime(new Date(2026, 11, 5, 0, 2))).toBe('2026-12-05 00:02')
  })

  it('解釈できない文字列はそのまま返す', () => {
    expect(fmtDateTime('not a date')).toBe('not a date')
  })
})

describe('fmtDateTimeWithSeconds', () => {
  it('fmtDateTime と同じ形に秒を 2 桁で足す', () => {
    expect(fmtDateTimeWithSeconds(new Date(2026, 11, 5, 0, 2, 7))).toBe('2026-12-05 00:02:07')
  })

  it('英語の画面でも同じ形で出す', () => {
    setLocale('en')
    expect(fmtDateTimeWithSeconds('2026-12-05T00:07:45+09:00')).toBe('2026-12-05 00:07:45')
  })

  it('解釈できない値は fmtDateTime と同じく、文字列ならそのまま返す', () => {
    expect(fmtDateTimeWithSeconds('not a date')).toBe('not a date')
    expect(fmtDateTimeWithSeconds(Number.NaN)).toBe('')
  })
})

describe('fmtMonthDay と fmtTime', () => {
  it('ほかの日時と同じ ISO の並びで、月日だけ・時分だけを 0 埋めして出す', () => {
    const value = new Date(2026, 8, 8, 3, 5).getTime()
    expect(fmtMonthDay(value)).toBe('09-08')
    expect(fmtTime(value)).toBe('03:05')
  })
})
