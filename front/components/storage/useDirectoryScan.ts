// 開いているディレクトリの配下の走査 (spec: 2026-08-18-directory-scan-design.md)。
//
// 一覧の帯 (ScanSummary) と内訳のダイアログ (ScanModal) が同じ状態を見るよう、見張りは
// 一覧 (StorageBrowser) が持つ。ダイアログに持たせると、走査を始めて閉じたとたんに帯が
// 「配下を集計する」に戻り、終わっても再読み込みするまで帯の数字が変わらなかった。
//
// 走査は worker で走るので、ページを開き直しても止まらない。開いた直後に実行中のジョブを
// 引き当てて、進み具合の見張りに戻る。

import { useCallback, useEffect, useReducer } from 'react'
import { api } from '../../lib/api/client'
import { ScanResult as ScanResultSchema, type Job, type LatestJobs, type ScanResult } from '../../lib/api/types'
import { translate } from '../../i18n/translate'

/** 実行中のジョブを見に行く間隔。worker は数秒ごとに数えた件数を書くので、1 秒で十分に追える。 */
const SCAN_POLL_INTERVAL_MS = 1000

export interface DirectoryScan {
  /** 保存済みの結果と実行中のジョブを引き終えたか。引く前は「まだ走査していません」と言えない。 */
  loaded: boolean
  /** 最後に成功した走査の結果。再走査の間も、再走査が失敗したあとも残し、前回の値として見せる。 */
  result: ScanResult | null
  /** result を数え終えた時刻 (ISO)。 */
  scannedAt: string | null
  /** 走査を投入したか、実行中か。 */
  running: boolean
  /** 実行中の走査が数えた件数。 */
  scannedCount: number
  /** 最後の成功より後に走査が失敗したときの文 (API の文)。result があれば、それは失敗より前の結果。 */
  error: string | null
  /** この画面で見張った走査が中止されたか。 */
  canceled: boolean
  start: () => void
  cancel: () => void
}

interface ScanState {
  /** どの場所の状態か。場所が変わった直後に前の場所の結果を出さないために持つ。 */
  target: string
  loaded: boolean
  result: ScanResult | null
  scannedAt: string | null
  jobId: number | null
  running: boolean
  scannedCount: number
  error: string | null
  canceled: boolean
}

// どの操作も、どの場所に向けたものかを持つ。場所を移ったあとに届いた前の場所の応答を捨てるため。
type ScanAction =
  | { type: 'latestLoaded'; target: string; latest: LatestScan }
  | { type: 'startRequested'; target: string }
  | { type: 'enqueued'; target: string; jobId: number }
  | { type: 'startFailed'; target: string; message: string }
  | { type: 'polled'; target: string; job: Job; result: ScanResult | null }

/** 開いた時点のジョブ。実行中なら見張りに戻り、最後に成功した結果を出し、その後に失敗していれば理由を添える。 */
interface LatestScan {
  running: { jobId: number; scannedCount: number } | null
  done: { result: ScanResult; scannedAt: string | null } | null
  /** 最後の成功より後に失敗した走査の理由。 */
  failure: string | null
}

const NO_LATEST_SCAN: LatestScan = { running: null, done: null, failure: null }

function initialState(target: string): ScanState {
  return {
    target, loaded: false, result: null, scannedAt: null,
    jobId: null, running: false, scannedCount: 0, error: null, canceled: false,
  }
}

function scanReducer(state: ScanState, action: ScanAction): ScanState {
  if (action.type === 'startRequested') {
    const current = state.target === action.target ? state : initialState(action.target)
    return { ...current, jobId: null, running: true, scannedCount: 0, error: null, canceled: false }
  }
  if (action.target !== state.target && action.type !== 'latestLoaded') return state
  switch (action.type) {
    case 'latestLoaded':
      return applyLatest(state, action.target, action.latest)
    case 'enqueued':
      return { ...state, jobId: action.jobId }
    case 'startFailed':
      return { ...state, running: false, error: action.message }
    case 'polled':
      return applyPolledJob(state, action.job, action.result)
  }
}

/** 開いた時点のジョブを反映する。引き終える前に走査を始めていたら、その見張りは捨てずに前回の結果だけを足す。
 *  実行中なら、その前の失敗は出さない。この画面で再走査を始めたときと同じく、走査の結果を待つ。 */
function applyLatest(state: ScanState, target: string, latest: LatestScan): ScanState {
  const previous = latest.done ? { result: latest.done.result, scannedAt: latest.done.scannedAt } : {}
  const startedHere = state.target === target && state.running
  if (startedHere) return { ...state, loaded: true, ...previous }
  const loaded = { ...initialState(target), loaded: true, ...previous }
  if (latest.running) {
    return { ...loaded, jobId: latest.running.jobId, running: true, scannedCount: latest.running.scannedCount }
  }
  return { ...loaded, error: latest.failure }
}

function applyPolledJob(state: ScanState, job: Job, result: ScanResult | null): ScanState {
  const scannedCount = job.progress?.kind === 'count' ? job.progress.done : state.scannedCount
  if (job.status === 'done' && result) {
    return { ...state, running: false, scannedCount, result, scannedAt: job.finishedAt ?? null }
  }
  if (job.status === 'error') {
    return { ...state, running: false, scannedCount, error: job.error ?? translate('scanModal.scanFailed') }
  }
  if (job.status === 'canceled') return { ...state, running: false, scannedCount, canceled: true }
  return { ...state, scannedCount }
}

/** 実行中・失敗のジョブは result が null なので、成功したジョブの結果だけを読む。 */
function readLatest(latest: LatestJobs | null): LatestScan {
  if (!latest) return NO_LATEST_SCAN
  const { active, latestDone, latestFailure } = latest
  return {
    running: active && { jobId: active.id, scannedCount: active.progress?.kind === 'count' ? active.progress.done : 0 },
    done: latestDone && { result: ScanResultSchema.parse(latestDone.result), scannedAt: latestDone.finishedAt ?? null },
    failure: latestFailure && (latestFailure.error ?? translate('scanModal.scanFailed')),
  }
}

export function useDirectoryScan(connectionId: string, bucket: string, prefix: string): DirectoryScan {
  const target = JSON.stringify([connectionId, bucket, prefix])
  const [stored, dispatch] = useReducer(scanReducer, target, initialState)
  // 場所が変わった直後 (最新のジョブを引く前) は、前の場所の結果を見せない。
  const state = stored.target === target ? stored : initialState(target)
  const { jobId, running } = state

  useEffect(() => {
    let cancelled = false
    api.latestScan(connectionId, bucket, prefix)
      .then(latest => { if (!cancelled) dispatch({ type: 'latestLoaded', target, latest: readLatest(latest) }) })
      // 引けなければ未走査として扱う。走査を始めれば、その結果が出る。
      .catch(() => { if (!cancelled) dispatch({ type: 'latestLoaded', target, latest: NO_LATEST_SCAN }) })
    return () => { cancelled = true }
  }, [connectionId, bucket, prefix, target])

  // 実行中だけ見張る。終わった (done・error・canceled) ら running が false になって止まる。
  useEffect(() => {
    if (jobId === null || !running) return
    let cancelled = false
    const poll = (): void => {
      api.getJob(jobId)
        .then(job => {
          if (cancelled) return
          const result = job.status === 'done' ? ScanResultSchema.parse(job.result) : null
          dispatch({ type: 'polled', target, job, result })
        })
        // 1 回取れなくても走査は worker で続いているので、次の回にまた見に行く。
        .catch(() => {})
    }
    const timer = window.setInterval(poll, SCAN_POLL_INTERVAL_MS)
    poll()
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [jobId, running, target])

  const start = useCallback(() => {
    dispatch({ type: 'startRequested', target })
    api.startScan(connectionId, bucket, prefix)
      .then(r => dispatch({ type: 'enqueued', target, jobId: r.jobId }))
      .catch((e: Error) => dispatch({ type: 'startFailed', target, message: e.message }))
  }, [connectionId, bucket, prefix, target])

  const cancel = useCallback(() => {
    if (jobId !== null) api.cancelJob(jobId).catch(() => {})
  }, [jobId])

  return {
    loaded: state.loaded,
    result: state.result,
    scannedAt: state.scannedAt,
    running: state.running,
    scannedCount: state.scannedCount,
    error: state.error,
    canceled: state.canceled,
    start,
    cancel,
  }
}
