// 同期プレイヤーのトラックごとの状態 (トラック ID をキーにした record と、トラック ID の集合) から、
// 外したトラックを取り除く。変わらなければ同じ参照を返し、余計な再描画を起こさない。

export function withoutTrackEntry<Value>(byTrackId: Record<string, Value>, trackId: string): Record<string, Value> {
  if (!(trackId in byTrackId)) return byTrackId
  const next = { ...byTrackId }
  delete next[trackId]
  return next
}

export function withoutTrackId(trackIds: Set<string>, trackId: string): Set<string> {
  if (!trackIds.has(trackId)) return trackIds
  const next = new Set(trackIds)
  next.delete(trackId)
  return next
}
