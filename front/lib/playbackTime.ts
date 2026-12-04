/** 再生位置や長さを「1:05」(分:秒。秒は 2 桁) にする。プレイヤーの時刻と時間軸の目盛りで使う。 */
export function formatPlaybackTime(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds))
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`
}
