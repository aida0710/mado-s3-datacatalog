import { useState } from 'react'
import {
  CartesianGrid, DefaultZIndexes, Line, LineChart, ReferenceLine, ResponsiveContainer,
  Tooltip, XAxis, YAxis,
} from 'recharts'
import { useDocumentTheme } from '@mado/design-system/react'
import type { CapacityPoint } from '../../lib/api/types'
import {
  capacityByteTicks, capacityChartData, capacityTimeDomain, capacityTimeTicks, latestValueSegments, type CapacityChartPoint,
} from '../../lib/capacityChart'
import { fmtSize, fmtCount, fmtDateTime, fmtMonthDay, fmtTime } from '../../lib/format'
import { useLocale } from '../../i18n/useLocale'
import { translate } from '../../i18n/translate'

// recharts は色を SVG の属性に書くので、CSS の変数がテーマで切り替わっても自分では
// 追従しない。描くたびに今のテーマの値を読み、テーマが変わったら描き直す。
// 値を読めない環境 (テスト) では変数の参照のまま渡す。
function readChartColors() {
  const style = getComputedStyle(document.documentElement)
  const read = (name: string) => style.getPropertyValue(name).trim() || `var(${name})`
  return {
    grid: read('--border'),
    axis: read('--border-strong'),
    tick: read('--muted'),
    line: read('--accent'),
    latest: read('--border-strong'),
    background: read('--background'),
  }
}

function CapacityTooltip({ active, payload, label }: {
  active?: boolean
  payload?: Array<{ payload?: CapacityChartPoint }>
  label?: number | string
}) {
  useLocale()
  const point = payload?.[0]?.payload
  if (!active || !point || point.totalBytes == null) return null
  return (
    <div className="capacity-tooltip">
      <p className="muted">{fmtDateTime(Number(label))}</p>
      <p className="capacity-tooltip-value">{fmtSize(point.totalBytes)}</p>
      {point.objectCount != null && (
        <p className="muted">
          {translate('capacityHistoryChart.objectCount', { value0: fmtCount(point.objectCount), count: point.objectCount })}
        </p>
      )}
    </div>
  )
}

// recharts は計測の線と補助線を同じ層 (zIndex 400) に描く。補助線を一つ奥に置き、点線と重なっても計測の線を上に見せる。
const LATEST_LINE_Z_INDEX = DefaultZIndexes.line - 1

// 目盛りもほかの日時と同じ ISO の並び (09-18・03:40) にする。言語ごとの書き方 (9/18) に任せると、
// 同じ画面の表やツールチップの日時と形がそろわない。
function formatTimeTick(value: number, unit: 'time' | 'date'): string {
  return unit === 'time' ? fmtTime(value) : fmtMonthDay(value)
}

/** バケット、またはバケット直下のディレクトリの容量推移。label は読み上げと表の見出しに使う。
 *  days は選んだ表示の期間で、横軸の範囲になる。 */
export default function CapacityHistoryChart({ points, days, label }: {
  points: CapacityPoint[]
  days: number
  label: string
}) {
  useLocale()
  // テーマが切り替わったら描き直す (下で色を読み直す)。
  useDocumentTheme()
  // 横軸の右端の「今」。描き直すたびに動かないよう、最初に描いた時刻で止める。
  const [shownAt] = useState(() => Date.now())
  const colors = readChartColors()
  const data = capacityChartData(points)
  const domain = capacityTimeDomain({ times: data.map(row => row.collectedAt), days, now: shownAt })
  const timeTicks = capacityTimeTicks(domain)
  const byteTicks = capacityByteTicks(Math.max(...points.map(point => point.totalBytes)))
  const latest = points.at(-1)?.totalBytes
  const latestSegments = latest === undefined ? [] : latestValueSegments(data)
  return (
    <div>
      <div className="capacity-chart-plot" role="img" aria-label={translate('capacityHistoryChart.capacityHistoryOf', { value0: label })}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 8, right: 12, bottom: 2, left: 2 }} accessibilityLayer>
            <CartesianGrid stroke={colors.grid} vertical={false} />
            <XAxis
              dataKey="collectedAt"
              type="number" scale="time" domain={domain} ticks={timeTicks.ticks} allowDataOverflow
              tickFormatter={value => formatTimeTick(Number(value), timeTicks.unit)}
              tick={{ fontSize: 11, fill: colors.tick }}
              axisLine={{ stroke: colors.axis }} tickLine={false}
            />
            <YAxis
              domain={[0, byteTicks.at(-1)!]} ticks={byteTicks}
              tickFormatter={value => fmtSize(Number(value))}
              width={70} tick={{ fontSize: 10, fill: colors.tick }}
              axisLine={false} tickLine={false}
            />
            <Tooltip content={<CapacityTooltip />} cursor={{ stroke: colors.axis }} />
            {/* 最新の値の補助線は、計測の線より奥に描く。 */}
            {latestSegments.map(([from, to]) => (
              <ReferenceLine
                key={from}
                segment={[{ x: from, y: latest }, { x: to, y: latest }]}
                stroke={colors.latest} strokeDasharray="3 4" zIndex={LATEST_LINE_Z_INDEX}
              />
            ))}
            {/* 欠測の区間は、下に敷いた点線だけが見えて「計測なし」と分かる。 */}
            <Line
              type="linear" dataKey="bridgeBytes" connectNulls isAnimationActive={false}
              stroke={colors.line} strokeWidth={1} strokeDasharray="2 4" dot={false} activeDot={false}
              legendType="none" tooltipType="none"
            />
            {/* 点は常に描く。前後が欠測の計測や、計測が 2 回だけのときも見えるように。 */}
            <Line
              type="linear" dataKey="totalBytes" name={translate('common.capacity')} connectNulls={false} isAnimationActive={false}
              stroke={colors.line} strokeWidth={1.75} dot={{ r: 2, fill: colors.line, strokeWidth: 0 }}
              activeDot={{ r: 3.5, fill: colors.line, stroke: colors.background }}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
      {/* 表に sr-only を直に付けると、表の幅は 1px に縮まず (表は中身の幅になる)、長いバケット名の
          caption で狭い画面のページが横に広がる。幅を 1px にできる div で包んで隠す。 */}
      <div className="sr-only">
        <table>
          <caption>{translate('capacityHistoryChart.capacityHistory', { value0: label })}</caption>
          <thead><tr><th>{translate('capacityHistoryChart.retrievedAt')}</th><th>{translate('columnHeader.capacity')}</th><th>{translate('columnHeader.objectCount')}</th></tr></thead>
          <tbody>{points.map(point => (
            <tr key={point.collectedAt}>
              <td>{fmtDateTime(point.collectedAt)}</td>
              <td>{fmtSize(point.totalBytes)}</td>
              <td>{fmtCount(point.objectCount)}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
    </div>
  )
}
