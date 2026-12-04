// 音声の時間軸とスペクトログラムの周波数軸の目盛り。人が読みやすい区切りの中から、
// 並べたときに重ならない刻みを選ぶ。

// 時間の刻みの候補 (秒)。
const TIME_STEPS_SEC = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600]
// 狭いドロワー (360px) に「0:00」の形の目盛りを並べても重ならない区間の数。
const MAX_TIME_INTERVALS = 5

// 周波数の刻みの候補 (Hz)。
const FREQUENCY_STEPS_HZ = [500, 1000, 2000, 4000, 5000, 10000, 20000]
// スペクトログラムは狭い枠では 100px ほどの高さになるので、区間は 3 つまでにする。
const MAX_FREQUENCY_INTERVALS = 3

function ticksUpTo(max: number, steps: number[], maxIntervals: number): number[] {
  if (!(max > 0)) return []
  const largest = steps[steps.length - 1] ?? max
  // 候補で足りないほど長いときは、最大の刻みの倍数で区間の数に収める。
  const step = steps.find(candidate => max / candidate <= maxIntervals)
    ?? largest * Math.ceil(max / largest / maxIntervals)
  const ticks: number[] = []
  for (let value = 0; value <= max; value += step) ticks.push(value)
  return ticks
}

/** 時間軸の目盛り (秒)。0 から長さまで。 */
export function timeTicks(durationSec: number): number[] {
  return ticksUpTo(durationSec, TIME_STEPS_SEC, MAX_TIME_INTERVALS)
}

/** 周波数軸の目盛り (Hz)。0 からナイキスト周波数 (サンプルレートの半分) まで。 */
export function frequencyTicks(nyquistHz: number): number[] {
  return ticksUpTo(nyquistHz, FREQUENCY_STEPS_HZ, MAX_FREQUENCY_INTERVALS)
}
