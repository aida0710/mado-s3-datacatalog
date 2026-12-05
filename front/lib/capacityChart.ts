// 容量の推移のグラフ (CapacityHistoryChart) に渡す値を、計測の点から組み立てる。描画は持たない。

import type { CapacityPoint } from './api/types'

export type CapacityChartPoint = {
  collectedAt: number
  /** 実線の値。欠測の区間に入れた行では null にして、実線を切る。 */
  totalBytes: number | null
  /** 欠測の区間を点線でつなぐための値。欠測の行では null にし、前後の計測どうしを結ばせる。 */
  bridgeBytes: number | null
  objectCount: number | null
}

/** 「全期間」を選んだときに API へ渡す日数。横軸は最初の計測から今までにする。 */
export const ALL_TIME_DAYS = 400

const MILLISECONDS_PER_HOUR = 3_600_000
const MILLISECONDS_PER_DAY = 86_400_000

// 計測の間隔の中央値のこの倍を超えて空いたら欠測とみなす。定期計測は周期どおりに走るが、
// 計測の遅れやリトライで 2 倍前後に伸びることはあるので、それより広くとる。
const GAP_FACTOR = 2.5

/** 計測の点を、欠測の区間を区別した行にする。
 *  欠測は設定の周期でなく実際の間隔の中央値から決める。定期計測が止まっていて手で数日おきに
 *  計測している接続や、周期を後から縮めた接続でも、ふだんの間隔を欠測と取り違えないため。 */
export function capacityChartData(points: CapacityPoint[]): CapacityChartPoint[] {
  const times = points.map(point => Date.parse(point.collectedAt))
  const gapMilliseconds = medianInterval(times) * GAP_FACTOR
  const rows: CapacityChartPoint[] = []
  points.forEach((point, index) => {
    const time = times[index]!
    const previousTime = times[index - 1]
    if (previousTime !== undefined && time - previousTime > gapMilliseconds) {
      rows.push({ collectedAt: (time + previousTime) / 2, totalBytes: null, bridgeBytes: null, objectCount: null })
    }
    rows.push({ collectedAt: time, totalBytes: point.totalBytes, bridgeBytes: point.totalBytes, objectCount: point.objectCount })
  })
  return rows
}

/** 最新の値の補助線を引く区間 (開始と終了の時刻)。補助線は昔の値と今の値を比べるためのもの。
 *  - 計測の無い期間には引かない。横軸は選んだ期間に固定してあるので、全幅に引くと、
 *    最初の計測より前もずっとその値だったように見える。
 *  - 欠測の区間 (点線) にも引かない。値が同じだと点線と重なり、どこが「計測なし」か分からなくなる。
 *  - どの計測も最新と同じ値なら引かない。実線と重なるだけで、比べるものが無い。 */
export function latestValueSegments(rows: CapacityChartPoint[]): Array<[number, number]> {
  const measured = rows.filter(row => row.totalBytes !== null)
  const latest = measured.at(-1)?.totalBytes
  if (latest === undefined || measured.every(row => row.totalBytes === latest)) return []
  // 実線でつながる計測のまとまり。欠測の行 (totalBytes が null) で区切る。
  const runs: CapacityChartPoint[][] = [[]]
  for (const row of rows) {
    if (row.totalBytes === null) runs.push([])
    else runs.at(-1)!.push(row)
  }
  return runs
    .filter(run => run.length >= 2)
    .map(run => [run[0]!.collectedAt, run.at(-1)!.collectedAt])
}

function medianInterval(times: number[]): number {
  const intervals = times.slice(1).map((time, index) => time - times[index]!).sort((a, b) => a - b)
  if (intervals.length === 0) return Infinity
  const middle = Math.floor(intervals.length / 2)
  return intervals.length % 2 === 1 ? intervals[middle]! : (intervals[middle - 1]! + intervals[middle]!) / 2
}

// 全期間のとき、最初の計測の点が左端の軸に半分隠れないよう、範囲の幅のこの割合だけ左を空ける。
const ALL_TIME_START_PADDING_RATIO = 0.03

/** 横軸の範囲。選んだ期間 (今から days 日前〜今) に固定し、期間を替えたら見た目も変わるようにする。
 *  全期間は最初の計測から今まで。今より後の計測 (開いたあとに更新した分) も入るよう、右端は延ばす。 */
export function capacityTimeDomain({ times, days, now }: { times: number[]; days: number; now: number }): [number, number] {
  const end = Math.max(now, ...times)
  if (days < ALL_TIME_DAYS) return [end - days * MILLISECONDS_PER_DAY, end]
  const first = Math.min(end - MILLISECONDS_PER_HOUR, ...times)
  return [first - (end - first) * ALL_TIME_START_PADDING_RATIO, end]
}

// 横軸の目盛りの間隔の候補。目盛りが多すぎて重ならないよう、MAX_TIME_TICKS 以下になる最小のものを使う。
const TIME_TICK_STEPS = [1, 3, 6, 12].map(hours => hours * MILLISECONDS_PER_HOUR)
  .concat([1, 2, 7, 14, 30, 60, 90].map(days => days * MILLISECONDS_PER_DAY))
const MAX_TIME_TICKS = 7

/** 横軸の目盛り。1 日より細かい間隔なら時刻 (HH:mm)、それ以外は日付で書く。区切りは端末の時刻に合わせる。 */
export function capacityTimeTicks([start, end]: [number, number]): { ticks: number[]; unit: 'time' | 'date' } {
  const span = end - start
  const step = TIME_TICK_STEPS.find(candidate => span / candidate <= MAX_TIME_TICKS) ?? TIME_TICK_STEPS.at(-1)!
  const first = new Date(start)
  if (step < MILLISECONDS_PER_DAY) {
    first.setMinutes(0, 0, 0)
  } else {
    first.setHours(0, 0, 0, 0)
  }
  const ticks: number[] = []
  for (let tick = first.getTime(); tick <= end; tick = nextTick(tick, step)) {
    if (tick >= start) ticks.push(tick)
  }
  return { ticks, unit: step < MILLISECONDS_PER_DAY ? 'time' : 'date' }
}

// 日単位の間隔は暦で進める。夏時間の切り替えの日でも 0 時にそろえるため。
function nextTick(tick: number, step: number): number {
  if (step < MILLISECONDS_PER_DAY) return tick + step
  const next = new Date(tick)
  next.setDate(next.getDate() + step / MILLISECONDS_PER_DAY)
  return next.getTime()
}

// 縦軸の目盛りの間隔 (単位あたり)。1024 を基準にした単位 (KiB・MiB…) で、きりのよい値にする。
const BYTE_TICK_STEPS = [1, 2, 2.5, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000]
const MAX_BYTE_TICK_INTERVALS = 4

/** 縦軸の目盛り (0 から)。23.8 MiB / 47.7 MiB のような半端な値にせず、0 / 25 / 50 / 75 / 100 MiB のようにする。 */
export function capacityByteTicks(maxBytes: number): number[] {
  if (maxBytes <= 0) return [0]
  let unit = 1
  while (maxBytes >= unit * 1024) unit *= 1024
  const stepInUnit = BYTE_TICK_STEPS.find(candidate => maxBytes / (candidate * unit) <= MAX_BYTE_TICK_INTERVALS) ?? 1024
  const step = stepInUnit * unit
  const intervals = Math.ceil(maxBytes / step)
  return Array.from({ length: intervals + 1 }, (_, index) => index * step)
}
