import { describe, expect, it } from 'vitest'
import { frequencyTicks, timeTicks } from './audioAxisTicks'
import { formatPlaybackTime } from './playbackTime'

describe('timeTicks', () => {
  it('12 秒の音声は 5 秒刻みで 0・5・10 秒に目盛りを置く', () => {
    expect(timeTicks(12)).toEqual([0, 5, 10])
  })

  it('長い音声は読みやすい区切りの中から、区間が 5 つ以下になる刻みを選ぶ', () => {
    expect(timeTicks(600)).toEqual([0, 120, 240, 360, 480, 600])
  })

  it('候補より長い音声も区間を 5 つ以下に収める', () => {
    expect(timeTicks(10 * 3600).length).toBeLessThanOrEqual(6)
  })

  it('長さが分からなければ目盛りを出さない', () => {
    expect(timeTicks(0)).toEqual([])
    expect(timeTicks(Number.NaN)).toEqual([])
  })
})

describe('frequencyTicks', () => {
  it('48 kHz の音声 (上端 24 kHz) は 10 kHz 刻みにする', () => {
    expect(frequencyTicks(24000)).toEqual([0, 10000, 20000])
  })

  it('16 kHz の音声 (上端 8 kHz) は 4 kHz 刻みで上端にも目盛りを置く', () => {
    expect(frequencyTicks(8000)).toEqual([0, 4000, 8000])
  })
})

describe('formatPlaybackTime', () => {
  it('分と 2 桁の秒にする', () => {
    expect(formatPlaybackTime(65.9)).toBe('1:05')
    expect(formatPlaybackTime(0)).toBe('0:00')
  })
})
