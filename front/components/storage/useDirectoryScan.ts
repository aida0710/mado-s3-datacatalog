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
import { ScanResult as ScanResultSchema, type Job, type ScanResult } from '../../lib/api/types'
import { translate } from '../../i18n/translate'

/** 実行中のジョブを見に行く間隔。worker は数秒ごとに数えた件数を書くので、1 秒で十分に追える。 */
const SCAN_POLL_INTERVAL_MS = 1000

export interface DirectoryScan {
  /** 保存済みの結果と実行中のジョブを引き終えたか。引く前は「まだ走査していません」と言えない。 */
  loaded: boolean
  /** 最後に成功した走査の結果。再走査の間も残し、前回の値として見せる。 */
  result: ScanResult | null
  /** result を数え終えた時刻 (ISO)。 */
  scannedAt: string | null
  /** 走査を投入したか、実行中か。 */
  running: boolean
  /** 実行中の走査が数えた件数。 */
  scannedCount: number
  /** この画面で見張った走査が失敗したときの文 (API の文)。 */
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

/** 開いた時点のジョブ。実行中なら見張りに戻り、終わっていれば結果を、失敗していれば理由を出す。 */
type LatestScan =
  | { kind: 'none' }
  | { kind: 'running'; jobId: number; scannedCount: number }
  | { kind: 'done'; result: ScanResult; scannedAt: string | null }
  | { kind: 'failed'; error: string }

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

/** 開いた時点のジョブを反映する。引き終える前に走査を始めていたら、その見張りは捨てずに前回の結果だけを足す。 */
function applyLatest(state: ScanState, target: string, latest: LatestScan): ScanState {
  const startedHere = state.target === target && state.running
  if (startedHere) {
    return latest.kind === 'done'
      ? { ...state, loaded: true, result: latest.result, scannedAt: latest.scannedAt }
      : { ...state, loaded: true }
  }
  const loaded = { ...initialState(target), loaded: true }
  if (latest.kind === 'running') {
    return { ...loaded, jobId: latest.jobId, running: true, scannedCount: latest.scannedCount }
  }
  if (latest.kind === 'done') return { ...loaded, result: latest.result, scannedAt: latest.scannedAt }
  if (latest.kind === 'failed') return { ...loaded, error: latest.error }
  return loaded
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

/** 実行中・失敗・中止のジョブは result が null なので、成功したジョブの結果だけを読む。 */
function readLatest(job: Job | null): LatestScan {
  if (!job) return { kind: 'none' }
  if (job.status === 'queued' || job.status === 'running') {
    return { kind: 'running', jobId: job.id, scannedCount: job.progress?.kind === 'count' ? job.progress.done : 0 }
  }
  if (job.status === 'done') {
    return { kind: 'done', result: ScanResultSchema.parse(job.result), scannedAt: job.finishedAt ?? null }
  }
  // 今の API は失敗・中止したジョブを最新として返さないが、返すようになったら失敗の理由を帯とダイアログに出す。
  if (job.status === 'error') return { kind: 'failed', error: job.error ?? translate('scanModal.scanFailed') }
  return { kind: 'none' }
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
      .then(job => { if (!cancelled) dispatch({ type: 'latestLoaded', target, latest: readLatest(job) }) })
      // 引けなければ未走査として扱う。走査を始めれば、その結果が出る。
      .catch(() => { if (!cancelled) dispatch({ type: 'latestLoaded', target, latest: { kind: 'none' } }) })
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
