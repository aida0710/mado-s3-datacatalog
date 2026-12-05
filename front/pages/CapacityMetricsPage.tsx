import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowRight, RefreshCw } from 'lucide-react'
import { api } from '../lib/api/client'
import type { CapacityBucketHistory, CapacityOverview, CapacityScanJob, Connection } from '../lib/api/types'
import { useConnection } from '../lib/connectionContext'
import { useHasPermission } from '../lib/useHasPermission'
import { fmtSize, fmtCapacityDelta, fmtCount, fmtDateTime } from '../lib/format'
import { storageDirectoryHref } from '../lib/route'
import { ALL_TIME_DAYS } from '../lib/capacityChart'
import { ViewBreadcrumb } from '../components/ViewBreadcrumb'
import { BucketPrefixCapacity } from '../components/storage/BucketPrefixCapacity'
import { ConnectionSettingsLink } from '../components/storage/ConnectionSettingsLink'
import { localizeMessage } from '../i18n/localizeMessage'
import { useLocale } from '../i18n/useLocale'
import { translate } from '../i18n/translate'

const CapacityHistoryChart = lazy(() => import('../components/storage/CapacityHistoryChart'))
const DAYS = [7, 30, 90, ALL_TIME_DAYS] as const

type CapacityTracking = CapacityOverview['tracking']

/** この接続で容量を計測できない理由。計測できれば null。メトリクス集計は配下の走査を使うので、走査の許可を先に見る。 */
function measuringNotAllowedReason(connection: Pick<Connection, 'scanEnabled' | 'capacityMetricsEnabled'>): string | null {
  if (!connection.scanEnabled) return translate('common.directoryScansAreNotAllowed')
  if (connection.capacityMetricsEnabled === false) return translate('capacityMetricsPage.capacityScansAreNotAllowed')
  return null
}

export default function CapacityMetricsPage({ connectionId }: { connectionId: string }) {
  useLocale()
  const [params, setParams] = useSearchParams()
  const parsedDays = Number(params.get('days'))
  const days = DAYS.includes(parsedDays as typeof DAYS[number]) ? parsedDays : 90
  // バケットの直下の「容量メトリクスを見る」から来たときのバケット。そのカードへ移って枠で示す。
  const focusedBucket = params.get('bucket')
  const [overview, setOverview] = useState<CapacityOverview | null>(null)
  const [loading, setLoading] = useState(true)
  const [scanning, setScanning] = useState(false)
  const [error, setError] = useState<string | null>(null)
  /** 「今すぐ全バケットを計測」で始めた計測のバケット数。終わったかどうかは scan.jobs から読む。 */
  const [startedScan, setStartedScan] = useState<{ bucketCount: number } | null>(null)
  const [clock, setClock] = useState(() => Date.now())
  const connection = useConnection()
  const canManageConnections = useHasPermission('connections:manage')
  // 「今すぐ全バケットを計測」の API (POST /storage/:id/capacity/scan) が求める権限。
  const canMeasureCapacity = useHasPermission('capacity:operate')
  const measuringNotAllowed = measuringNotAllowedReason(connection)

  const refresh = useCallback(async () => {
    setLoading(true)
    try {
      setOverview(await api.capacityOverview(connectionId, days))
      setError(null)
    } catch (cause) {
      setError((cause as Error).message)
    } finally {
      setLoading(false)
    }
  }, [connectionId, days])

  useEffect(() => {
    let active = true
    api.capacityOverview(connectionId, days)
      .then(result => {
        if (!active) return
        setOverview(result)
        setError(null)
      })
      .catch(cause => { if (active) setError((cause as Error).message) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [connectionId, days])

  const scanJobs = overview?.scan.jobs ?? []
  const scanActive = scanJobs.length > 0

  useEffect(() => {
    if (!scanActive) return
    let active = true
    let refreshing = false
    const timer = window.setInterval(() => {
      setClock(Date.now())
      if (refreshing) return
      refreshing = true
      api.capacityOverview(connectionId, days)
        .then(result => {
          if (!active) return
          setOverview(result)
          setError(null)
        })
        .catch(cause => { if (active) setError((cause as Error).message) })
        .finally(() => { refreshing = false })
    }, 2000)
    return () => {
      active = false
      window.clearInterval(timer)
    }
  }, [connectionId, days, scanActive])

  const updateDays = (value: number) => {
    setLoading(true)
    setParams(previous => {
      const next = new URLSearchParams(previous)
      next.set('view', 'capacity')
      // 期間を替えても、見に来たバケットは同じなので bucket は残す。
      next.set('days', String(value))
      return next
    })
  }

  const scanAll = async () => {
    setScanning(true)
    setStartedScan(null)
    try {
      const result = await api.startCapacityScan(connectionId)
      // 計測中のジョブを含む一覧と一緒に出す。先に出すと、古い一覧では計測が終わったように見える。
      const nextOverview = await api.capacityOverview(connectionId, days)
      setStartedScan({ bucketCount: result.jobs.length })
      setOverview(nextOverview)
      setClock(Date.now())
      setError(null)
    } catch (cause) {
      setError((cause as Error).message)
    } finally {
      setScanning(false)
    }
  }

  const measured = overview?.buckets.flatMap(bucket => bucket.points.at(-1) ?? []) ?? []
  const totalBytes = measured.reduce((sum, point) => sum + point.totalBytes, 0)
  const totalObjects = measured.reduce((sum, point) => sum + point.objectCount, 0)
  const measuredCount = measured.length
  const bucketCount = overview?.buckets.length ?? 0
  const activeByBucket = new Map(scanJobs.map(job => [job.bucket, job]))
  const sortedBuckets = overview ? [...overview.buckets].sort(compareBucketCapacity) : []

  return (
    <section>
      <ViewBreadcrumb
        connectionId={connectionId}
        label={translate('capacityMetricsPage.bucketCapacityMetrics')}
        href={`/storage/${encodeURIComponent(connectionId)}/?view=capacity`}
        description={translate('capacityMetricsPage.displaysCompleteScanResultsForEveryBucketIn')}
      />

      {scanActive && <ScanActivity jobs={scanJobs} now={clock} />}

      {overview && (
        <dl className="capacity-summary">
          <Metric
            label={translate('capacityMetricsPage.totalBucketCapacity')}
            value={measuredCount ? fmtSize(totalBytes) : '—'}
            limit={measuredCount && overview.capacityBytes !== null ? { usedBytes: totalBytes, capacityBytes: overview.capacityBytes } : undefined}
          />
          <Metric label={translate('capacityMetricsPage.totalBucketObjectCount')} value={measuredCount ? fmtCount(totalObjects) : '—'} />
          <Metric label={translate('capacityMetricsPage.measurementCoverage')} value={translate('capacityMetricsPage.buckets', { value0: fmtCount(measuredCount), value1: fmtCount(bucketCount) })} />
        </dl>
      )}

      {/* 期間の切り替えと、計測の予定・今すぐ計測・表示の更新。一覧の上の帯と同じ形。
          見出しの右はどの Storage の画面でも同じ (接続先・コピー・上へ) にしておく。 */}
      <div className="capacity-toolbar">
        <div className="capacity-period" role="group" aria-label={translate('capacityMetricsPage.timeRange')}>
          {DAYS.map(value => (
            <button key={value} type="button" className="button small" aria-pressed={days === value} onClick={() => updateDays(value)}>
              {value === ALL_TIME_DAYS ? translate('capacityMetricsPage.allTime') : translate('capacityMetricsPage.days', { value0: value })}
            </button>
          ))}
        </div>
        <div className="capacity-toolbar-end">
          {/* 一覧を取れないとき (鍵の誤りなど) こそ直す場所が要るので、接続設定へのリンクは失敗しても出す。 */}
          {(overview || canManageConnections) && (
            <p className="muted">
              {overview && trackingScheduleText(overview.tracking)}
              {overview && canManageConnections && ' · '}
              {canManageConnections && <Link to={`/settings/connections/${encodeURIComponent(connectionId)}`}>{translate('capacityMetricsPage.connectionSettings')}</Link>}
            </p>
          )}
          {canMeasureCapacity && (
            <button
              type="button"
              className="button small"
              // 一覧を取れていなければ、押しても計測するバケットが無い (計測も一覧から始める)。
              disabled={!overview || overview.bucketListError !== null || scanning || scanActive || measuringNotAllowed !== null}
              title={measuringNotAllowed ?? undefined}
              onClick={() => void scanAll()}
            >
              {scanning ? translate('capacityMetricsPage.starting') : scanActive ? translate('capacityMetricsPage.measuring') : translate('capacityMetricsPage.measureAllBucketsNow')}
            </button>
          )}
          <button
            type="button"
            className="icon-button"
            disabled={loading}
            onClick={() => void refresh()}
            aria-label={translate('capacityMetricsPage.refreshView')}
            title={translate('capacityMetricsPage.refreshView')}
          >
            <RefreshCw size={16} aria-hidden="true" className={loading ? 'spin' : undefined} />
          </button>
        </div>
      </div>

      {/* 計測できない理由を書かないと、今すぐ計測が灰色なだけで、カードも「2回計測すると…」のまま待たされる。 */}
      {measuringNotAllowed && (
        <p className="notice">
          <span>{measuringNotAllowed}</span>
          <ConnectionSettingsLink connectionId={connectionId} />
        </p>
      )}
      {overview?.bucketListError && <BucketListFailure message={overview.bucketListError} />}
      {overview?.tracking.enabled && overview.tracking.lastStatus === 'error' && <TrackingFailure tracking={overview.tracking} />}
      {startedScan && (scanActive ? (
        <p className="notice">
          {translate('capacityMetricsPage.startedMeasuringBucketsResultsAppearAsEachMeasurement', { value0: fmtCount(startedScan.bucketCount) })}</p>
      ) : (
        <p className="notice success">{translate('capacityMetricsPage.measurementFinished')}</p>
      ))}
      {error && <p className="notice error">{localizeMessage(error)}</p>}
      {loading && !overview && <p className="state-message">{translate('common.loading')}</p>}
      {/* 一覧を取れなかったときは、バケットが無いのか分からない。 */}
      {!loading && overview?.buckets.length === 0 && overview.bucketListError === null && (
        <p className="state-message">{translate('common.noBucketsFound')}</p>
      )}

      {overview && (
        <div className="capacity-buckets" aria-busy={loading}>
          {sortedBuckets.map(bucket => (
            <BucketMetrics
              key={bucket.bucket}
              connectionId={connectionId}
              history={bucket}
              days={days}
              scanJob={activeByBucket.get(bucket.bucket)}
              focused={bucket.bucket === focusedBucket}
              measuringNotAllowed={measuringNotAllowed}
            />
          ))}
        </div>
      )}
    </section>
  )
}

/** 定期計測の予定。2 回目の計測 (グラフが出る) をいつまで待てばよいかが分かるよう、次回と前回の時刻を添える。 */
function trackingScheduleText(tracking: CapacityTracking): string {
  if (!tracking.enabled) return translate('capacityMetricsPage.periodicMeasurementsStopped')
  const parts = [translate('capacityMetricsPage.measureAllBucketsEveryHours', { value0: Math.round(tracking.intervalSeconds / 3600) })]
  if (tracking.nextRunAt) parts.push(translate('capacityMetricsPage.nextRun', { value0: fmtDateTime(tracking.nextRunAt) }))
  if (tracking.lastAttemptAt) parts.push(translate('capacityMetricsPage.lastAttempt', { value0: fmtDateTime(tracking.lastAttemptAt) }))
  return parts.join(' · ')
}

/** ストレージからバケットの一覧を取れなかったこと。出しているのは計測済みの値だと添え、理由は API の文をそのまま出す。 */
function BucketListFailure({ message }: { message: string }) {
  useLocale()
  return (
    <p className="notice error">
      <span>
        {translate('capacityMetricsPage.bucketListFailedShowingMeasuredValues')}
        <span className="notice-detail">{localizeMessage(message)}</span>
      </span>
    </p>
  )
}

/** 定期計測が失敗し続けていること。理由は API の文をそのまま出す。 */
function TrackingFailure({ tracking }: { tracking: CapacityTracking }) {
  useLocale()
  return (
    <p className="notice error">
      <span>
        {translate('capacityMetricsPage.scheduledMeasurementFailing', { value0: fmtCount(tracking.consecutiveFailures) })}
        {tracking.lastError && <span className="notice-detail">{localizeMessage(tracking.lastError)}</span>}
      </span>
    </p>
  )
}

function compareBucketCapacity(a: CapacityBucketHistory, b: CapacityBucketHistory): number {
  const aBytes = a.points.at(-1)?.totalBytes ?? null
  const bBytes = b.points.at(-1)?.totalBytes ?? null
  if (aBytes === null && bBytes !== null) return 1
  if (aBytes !== null && bBytes === null) return -1
  if (aBytes !== null && bBytes !== null && aBytes !== bBytes) return aBytes < bBytes ? 1 : -1
  return a.bucket.localeCompare(b.bucket)
}

// 経過時間は「何分目」で出す (始まった直後が 1 分目)。
const MILLISECONDS_PER_MINUTE = 60_000

function currentMinute(startedAt: string, now: number): string {
  const elapsed = Math.max(0, now - new Date(startedAt).getTime())
  return translate('capacityMetricsPage.currentMinute', { value0: Math.floor(elapsed / MILLISECONDS_PER_MINUTE) + 1 })
}

function ScanActivity({ jobs, now }: { jobs: CapacityScanJob[]; now: number }) {
  useLocale()
  const running = jobs.find(job => job.status === 'running')
  const queuedCount = jobs.filter(job => job.status === 'queued').length
  if (!running) {
    return (
      <div className="notice capacity-activity" role="status" aria-live="polite">
        <span className="storage-pulse-dot" aria-hidden="true" />
        <div>
          <p className="capacity-activity-title">{translate('capacityMetricsPage.waitingForMeasurementToStart')}</p>
          <p className="muted">{translate('capacityMetricsPage.bucketsQueued', { value0: fmtCount(queuedCount) })}</p>
        </div>
      </div>
    )
  }
  return (
    <div className="notice capacity-activity" role="status" aria-live="polite">
      <span className="storage-pulse-dot" aria-hidden="true" />
      <div>
        <p className="capacity-activity-title" title={running.bucket}>{translate('capacityMetricsPage.scanning', { value0: running.bucket })}</p>
        <p className="muted mono">
          {translate('capacityMetricsPage.scanProgress', {
            value0: currentMinute(running.startedAt ?? running.createdAt, now),
            value1: fmtCount(running.objectCount),
            value2: fmtCount(queuedCount),
          })}
        </p>
      </div>
    </div>
  )
}

function BucketMetrics({ connectionId, history, days, scanJob, focused, measuringNotAllowed }: {
  connectionId: string
  history: CapacityBucketHistory
  days: number
  scanJob?: CapacityScanJob
  /** URL の bucket で指されたカード。開いたときに 1 度だけそこまで移る。 */
  focused: boolean
  /** この接続で計測できない理由。グラフが無いときに「2回計測すると…」の代わりに出す。 */
  measuringNotAllowed: string | null
}) {
  useLocale()
  const article = useRef<HTMLElement>(null)
  useEffect(() => {
    if (focused) article.current?.scrollIntoView?.({ block: 'start' })
  }, [focused])
  const latest = history.points.at(-1)
  const previous = history.points.at(-2)
  return (
    <article ref={article} className={focused ? 'capacity-bucket focused' : 'capacity-bucket'} aria-current={focused || undefined}>
      <div className="capacity-bucket-heading">
        <h3 title={history.bucket}>{history.bucket}</h3>
        <div className="capacity-bucket-actions">
          {scanJob && (
            <span className={`status-badge ${scanJob.status === 'running' ? 'status-info' : 'status-neutral'}`}>
              {scanJob.status === 'running' ? translate('capacityMetricsPage.scanningItems', { value0: fmtCount(scanJob.objectCount) }) : translate('capacityMetricsPage.waitingForMeasurement')}
            </span>
          )}
          <Link className="capacity-open-link" to={storageDirectoryHref(connectionId, history.bucket, '')}>
            {translate('common.open')}<ArrowRight size={12} aria-hidden="true" />
          </Link>
        </div>
      </div>
      <dl className="capacity-metrics">
        <CompactMetric label={translate('capacityMetricsPage.currentCapacity')} value={latest ? fmtSize(latest.totalBytes) : '—'} />
        <CompactMetric label={translate('common.changeSincePrevious')} value={latest && previous ? fmtCapacityDelta({ current: latest.totalBytes, previous: previous.totalBytes }) : '—'} />
        <CompactMetric label={translate('common.objectCount')} value={latest ? fmtCount(latest.objectCount) : '—'} />
        <CompactMetric label={translate('capacityMetricsPage.lastRetrieved')} value={latest ? fmtDateTime(latest.collectedAt) : '—'} />
      </dl>
      {history.lastError && !scanJob && <p className="notice error">{localizeMessage(history.lastError)}</p>}
      <div className="capacity-chart">
        <BucketChart history={history} days={days} measuringNotAllowed={measuringNotAllowed} />
      </div>
      {/* 空のバケットには直下のディレクトリも無いので、内訳の欄ごと出さない。 */}
      {latest && latest.objectCount > 0 && (
        <BucketPrefixCapacity
          connectionId={connectionId}
          bucket={history.bucket}
          bucketTotalBytes={latest.totalBytes}
          bucketObjectCount={latest.objectCount}
          prefixes={history.prefixes}
          days={days}
        />
      )}
    </article>
  )
}

/** バケットの容量推移。ずっと空のバケットは 0 の線だけのグラフになるので、代わりに空だと書く。 */
function BucketChart({ history, days, measuringNotAllowed }: {
  history: CapacityBucketHistory
  days: number
  measuringNotAllowed: string | null
}) {
  useLocale()
  if (history.points.length > 0 && history.points.every(point => point.objectCount === 0)) {
    return <p className="capacity-chart-empty">{translate('capacityMetricsPage.emptyBucket')}</p>
  }
  // 計測できない接続で「2回計測すると…」と書くと、待てば出るように読める。
  if (history.points.length < 2) {
    return <p className="capacity-chart-empty">{measuringNotAllowed ?? translate('common.aGraphIsAvailableAfterTwoMeasurements')}</p>
  }
  return (
    <Suspense fallback={<p className="capacity-chart-placeholder">{translate('common.loadingGraph')}</p>}>
      <CapacityHistoryChart points={history.points} days={days} label={history.bucket} />
    </Suspense>
  )
}

/** 見出しの下の合計。数字は h2 程度の大きさで出す。接続に容量の上限があれば、上限と使用率を添える。 */
function Metric({ label, value, limit }: {
  label: string
  value: string
  limit?: { usedBytes: number; capacityBytes: number }
}) {
  useLocale()
  const overLimit = limit !== undefined && limit.usedBytes > limit.capacityBytes
  return (
    <div>
      <dt>{label}</dt>
      <dd className={overLimit ? 'capacity-over-limit' : undefined}>
        {value}
        {limit && (
          <small className="capacity-limit">
            {translate('capacityMetricsPage.ofCapacityLimit', {
              value0: fmtSize(limit.capacityBytes),
              value1: Math.round((limit.usedBytes / limit.capacityBytes) * 100),
            })}
          </small>
        )}
      </dd>
    </div>
  )
}

/** バケットごとの値。幅が狭いときは 1 行に収まらない分を省略し、title で全部を見せる。 */
function CompactMetric({ label, value }: { label: string; value: string }) {
  useLocale()
  return (
    <div>
      <dt>{label}</dt>
      <dd title={value}>{value}</dd>
    </div>
  )
}
