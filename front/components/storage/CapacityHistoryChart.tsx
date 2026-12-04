import { useState } from 'react'
import {
  CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer,
  Tooltip, XAxis, YAxis,
} from 'recharts'
import { useDocumentTheme } from '@mado/design-system/react'
import type { CapacityPoint } from '../../lib/api/types'
import {
  capacityByteTicks, capacityChartData, capacityTimeDomain, capacityTimeTicks, type CapacityChartPoint,
} from '../../lib/capacityChart'
import { fmtSize, fmtCount, fmtDateTimeWithSeconds } from '../../lib/format'
import { getIntlLocale } from '../../i18n/locale'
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
      <p className="muted">{fmtDateTimeWithSeconds(Number(label))}</p>
      <p className="capacity-tooltip-value">{fmtSize(point.totalBytes)}</p>
      <p className="muted">{point.objectCount == null ? null : fmtCount(point.objectCount)} {translate('capacityHistoryChart.objects', { count: point.objectCount ?? 0 })}</p>
    </div>
  )
}

function formatTimeTick(value: number, unit: 'time' | 'date'): string {
  const date = new Date(value)
  return unit === 'time'
    ? date.toLocaleTimeString(getIntlLocale(), { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    : date.toLocaleDateString(getIntlLocale(), { month: 'numeric', day: 'numeric' })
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
            {latest !== undefined && <ReferenceLine y={latest} stroke={colors.latest} strokeDasharray="3 4" />}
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
      <table className="sr-only">
        <caption>{translate('capacityHistoryChart.capacityHistory', { value0: label })}</caption>
        <thead><tr><th>{translate('capacityHistoryChart.retrievedAt')}</th><th>{translate('common.capacity')}</th><th>{translate('common.objectCount')}</th></tr></thead>
        <tbody>{points.map(point => (
          <tr key={point.collectedAt}>
            <td>{fmtDateTimeWithSeconds(point.collectedAt)}</td>
            <td>{fmtSize(point.totalBytes)}</td>
            <td>{fmtCount(point.objectCount)}</td>
          </tr>
        ))}</tbody>
      </table>
    </div>
  )
}
