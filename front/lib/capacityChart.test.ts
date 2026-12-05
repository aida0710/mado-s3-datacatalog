import { describe, expect, it } from 'vitest'
import {
  ALL_TIME_DAYS, capacityByteTicks, capacityChartData, capacityTimeDomain, capacityTimeTicks, latestValueSegments,
} from './capacityChart'

const DAY = 86_400_000
const MIB = 1024 ** 2

const pointAt = (collectedAt: string, totalBytes = 100) => ({ collectedAt, totalBytes, objectCount: 1 })

describe('capacityChartData', () => {
  it('ふだんの計測の間隔の2.5倍を超えて空いた区間は、実線を切って点線だけでつなぐ', () => {
    const result = capacityChartData([
      pointAt('2026-09-01T00:00:00Z'),
      pointAt('2026-09-02T00:00:00Z'),
      pointAt('2026-09-03T00:00:00Z'),
      pointAt('2026-09-07T00:00:00Z', 200),
    ])
    expect(result).toHaveLength(5)
    expect(result[3]).toMatchObject({ totalBytes: null, bridgeBytes: null })
    expect(result[4]).toMatchObject({ totalBytes: 200, bridgeBytes: 200 })
  })

  // 定期計測を止めて手で数日おきに計測している接続で、グラフが空にならないこと。
  it('数日おきの計測でも、ふだんの間隔なら欠測にしない', () => {
    const result = capacityChartData(['2026-09-01', '2026-09-05', '2026-09-08', '2026-09-12', '2026-09-15']
      .map(day => pointAt(`${day}T00:00:00Z`)))
    expect(result.every(row => row.totalBytes !== null)).toBe(true)
  })

  it('計測が2回だけなら欠測を入れない', () => {
    expect(capacityChartData([pointAt('2026-09-01T00:00:00Z'), pointAt('2026-09-30T00:00:00Z')])).toHaveLength(2)
  })
})

describe('latestValueSegments', () => {
  const time = (day: string) => Date.parse(`${day}T00:00:00Z`)

  it('最新の値の補助線は、最初の計測から最後の計測までに引き、計測の無い期間へ伸ばさない', () => {
    const rows = capacityChartData([pointAt('2026-09-01T00:00:00Z', 100), pointAt('2026-09-02T00:00:00Z', 200)])
    expect(latestValueSegments(rows)).toEqual([[time('2026-09-01'), time('2026-09-02')]])
  })

  // 値が同じだと、欠測の点線と補助線が重なって「計測なし」の区間が見分けられない。
  it('欠測の区間には補助線を引かない', () => {
    const rows = capacityChartData([
      pointAt('2026-09-01T00:00:00Z', 200),
      pointAt('2026-09-02T00:00:00Z', 200),
      pointAt('2026-09-03T00:00:00Z', 100),
      pointAt('2026-09-09T00:00:00Z', 150),
      pointAt('2026-09-10T00:00:00Z', 200),
    ])
    expect(latestValueSegments(rows)).toEqual([
      [time('2026-09-01'), time('2026-09-03')],
      [time('2026-09-09'), time('2026-09-10')],
    ])
  })

  it('どの計測も最新と同じ値なら、補助線を引かない', () => {
    const rows = capacityChartData([
      pointAt('2026-09-01T00:00:00Z'), pointAt('2026-09-02T00:00:00Z'), pointAt('2026-09-08T00:00:00Z'),
    ])
    expect(latestValueSegments(rows)).toEqual([])
  })
})

describe('capacityTimeDomain', () => {
  const now = Date.parse('2026-12-05T00:00:00Z')
  const times = [now - 8000, now - 1000]

  it('選んだ期間を今から遡った範囲にする', () => {
    expect(capacityTimeDomain({ times, days: 7, now })).toEqual([now - 7 * DAY, now])
  })

  it('全期間は最初の計測から今までにし、最初の点が軸に隠れないよう左を少し空ける', () => {
    const [start, end] = capacityTimeDomain({ times: [now - 3 * DAY, now - DAY], days: ALL_TIME_DAYS, now })
    expect(end).toBe(now)
    expect(start).toBeLessThan(now - 3 * DAY)
    expect(start).toBeGreaterThan(now - 4 * DAY)
  })

  it('開いたあとの計測も入るよう、右端を最後の計測まで延ばす', () => {
    expect(capacityTimeDomain({ times: [now + 5000], days: 7, now })[1]).toBe(now + 5000)
  })
})

describe('capacityTimeTicks', () => {
  it('1日に収まる範囲は時刻で目盛りを打つ', () => {
    const start = new Date(2026, 11, 5, 0, 10).getTime()
    const result = capacityTimeTicks([start, start + 5 * 3_600_000])
    expect(result.unit).toBe('time')
    expect(result.ticks[0]).toBe(new Date(2026, 11, 5, 1, 0).getTime())
  })

  it('何日にもわたる範囲は、0時にそろえた日付で目盛りを打ち、多くても7本にする', () => {
    const end = new Date(2026, 11, 5, 9, 30).getTime()
    const result = capacityTimeTicks([end - 90 * DAY, end])
    expect(result.unit).toBe('date')
    expect(result.ticks.length).toBeLessThanOrEqual(7)
    expect(new Date(result.ticks[0]!).getHours()).toBe(0)
  })
})

describe('capacityByteTicks', () => {
  it('1024を基準にしたきりのよい値で目盛りを打つ', () => {
    expect(capacityByteTicks(84.6 * MIB)).toEqual([0, 25, 50, 75, 100].map(value => value * MIB))
  })

  it('小さなバケットはバイトのきりのよい値にする', () => {
    expect(capacityByteTicks(208)).toEqual([0, 100, 200, 300])
  })
})
