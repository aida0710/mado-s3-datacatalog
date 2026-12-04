// 全体に占める割合の横棒と百分率。容量メトリクスの直下のディレクトリの表と、配下の集計の内訳の表で
// 同じ形にそろえるため、ここに 1 つだけ置く。

export function ShareBar({ share }: { share: number }) {
  const percent = Math.min(100, Math.max(0, share * 100))
  return (
    <span className="share-bar">
      <span className="storage-meter" aria-hidden="true">
        <span style={{ width: `${percent}%` }} />
      </span>
      <span className="mono">{percent.toFixed(1)}%</span>
    </span>
  )
}
