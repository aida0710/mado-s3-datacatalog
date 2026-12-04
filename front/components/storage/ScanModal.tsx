// ディレクトリ配下のオブジェクト数・サイズの内訳
// (spec: 2026-08-18-directory-scan-design.md)。
//
// 走査はキューで走るので、ダイアログを閉じても止まらない。閉じて後から見に来れば
// 結果がある。止めたいときは「中止」を押す。
//
// 進捗にパーセンテージは出ない。S3 には件数を返す API が無く、初回の走査では
// 分母が原理的に出せないため。「112,000 件」と実数だけを出す。
//
// 走査中と結果で骨格 (.scan-figures) を保つ。完了時に「走査済み」が
// 「オブジェクト / 合計サイズ」へ置き換わるだけで、レイアウトが飛ばない。

import { useCallback, useEffect, useRef, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { api } from '../../lib/api/client'
import { SCAN_CHILDREN_LIMIT, ScanResult as ScanResultSchema, type ScanResult } from '../../lib/api/types'
import { fmtCacheAge, fmtCount, fmtSize } from '../../lib/format'
import { Dialog } from '@mado/design-system/react'
import { EstimatePanel } from './EstimatePanel'
import { ShareBar } from './ShareBar'
import { localizeMessage } from '../../i18n/localizeMessage'
import { useLocale } from '../../i18n/useLocale'
import { translate } from '../../i18n/translate'

interface Props {
  connectionId: string
  bucket: string
  prefix: string
  onClose: () => void
  /** 走査が完了したとき。呼び出し側が要約表示を更新するのに使う。 */
  onResult?: (r: ScanResult) => void
}

const POLL_MS = 1000

interface BreakdownRow {
  label: string
  objectCount: number
  totalBytes: number
}

/** 表に出した行に入らなかった分 (全体から行の合計を引いたもの)。無ければ null。 */
function remainderRow(label: string, total: ScanResult, rows: BreakdownRow[]): BreakdownRow | null {
  const totalBytes = total.totalBytes - rows.reduce((sum, row) => sum + row.totalBytes, 0)
  const objectCount = total.objectCount - rows.reduce((sum, row) => sum + row.objectCount, 0)
  if (totalBytes <= 0 && objectCount <= 0) return null
  return { label, objectCount: Math.max(0, objectCount), totalBytes: Math.max(0, totalBytes) }
}

/** 内訳の表。棒と割合は全体のサイズを分母にする。行どうしで比べると、全体の一部しか無い行が満杯に見えるため。
 *  行に入らなかった分を最後の行にまとめ、行の合計が全体と合うようにする。 */
function Breakdown({ title, rows, remainder, totalBytes }: {
  title: string
  rows: BreakdownRow[]
  remainder: BreakdownRow | null
  totalBytes: number
}) {
  useLocale()
  if (rows.length === 0) return null
  const share = (row: BreakdownRow) => (totalBytes > 0 ? row.totalBytes / totalBytes : 0)
  return (
    <div className="table-scroll">
      <table className="scan-table">
        <thead>
          <tr>
            <th scope="col">{title}</th>
            <th scope="col" className="numeric scan-col-count">{translate('scanModal.count')}</th>
            <th scope="col" className="numeric scan-col-size">{translate('scanModal.size')}</th>
            <th scope="col" className="scan-col-share">{translate('scanModal.share')}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(r => (
            <tr key={r.label}>
              <td className="mono break-word">{r.label}</td>
              <td className="numeric mono">{fmtCount(r.objectCount)}</td>
              <td className="numeric mono nowrap">{fmtSize(r.totalBytes)}</td>
              <td className="scan-col-share"><ShareBar share={share(r)} /></td>
            </tr>
          ))}
          {remainder && (
            <tr>
              <td className="muted">{remainder.label}</td>
              <td className="numeric mono">{fmtCount(remainder.objectCount)}</td>
              <td className="numeric mono nowrap">{fmtSize(remainder.totalBytes)}</td>
              <td className="scan-col-share"><ShareBar share={share(remainder)} /></td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  )
}

/** 走査の結果の内訳 2 つ (サブディレクトリ・拡張子)。 */
function ScanBreakdowns({ result }: { result: ScanResult }) {
  useLocale()
  const children = result.children.map(c => ({ label: c.name, objectCount: c.objectCount, totalBytes: c.totalBytes }))
  const extensions = result.extensions.map(e => ({ label: e.ext, objectCount: e.objectCount, totalBytes: e.totalBytes }))
  // 上限に満たなければサブディレクトリは全部入っているので、残りは直下のファイルだけ。
  const childrenRemainderLabel = result.children.length < SCAN_CHILDREN_LIMIT
    ? translate('scanModal.rootFiles')
    : translate('scanModal.rootFilesAndOtherDirectories')
  return (
    <>
      <Breakdown
        title={translate('scanModal.subdirectories')}
        rows={children}
        remainder={remainderRow(childrenRemainderLabel, result, children)}
        totalBytes={result.totalBytes}
      />
      <Breakdown
        title={translate('scanModal.extensions')}
        rows={extensions}
        remainder={remainderRow(translate('scanModal.otherExtensions'), result, extensions)}
        totalBytes={result.totalBytes}
      />
    </>
  )
}

/** 走査の結果。件数・合計と、途中までなら断り、内訳。 */
function ScanResultView({ result }: { result: ScanResult }) {
  useLocale()
  return (
    <>
      <div className="scan-figures">
        <div className="scan-figure">
          <span className="muted">{translate('scanModal.objects')}</span>
          <span className="scan-figure-value">
            {fmtCount(result.objectCount)}<small>{translate('common.items', { count: result.objectCount })}</small>
          </span>
        </div>
        <div className="scan-figure">
          <span className="muted">{translate('scanModal.totalSize')}</span>
          <span className="scan-figure-value">{fmtSize(result.totalBytes)}</span>
        </div>
      </div>
      {result.partial && (
        <p className="notice warning">
          {translate('scanModal.partialAfterCounting', { value0: fmtCount(result.objectCount) })}</p>
      )}
      <ScanBreakdowns result={result} />
    </>
  )
}

export function ScanModal({ connectionId, bucket, prefix, onClose, onResult }: Props) {
  useLocale()
  const [result, setResult] = useState<ScanResult | null>(null)
  const [scannedAt, setScannedAt] = useState<string | null>(null)
  const [jobId, setJobId] = useState<number | null>(null)
  const [running, setRunning] = useState(false)
  const [canceled, setCanceled] = useState(false)
  const [scanned, setScanned] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [tab, setTab] = useState<'breakdown' | 'estimate'>('breakdown')
  const timer = useRef<number | null>(null)

  // 開いた直後に、実行中のジョブか保存済みの結果を引く。
  //
  // 走査は worker で走るのでリロードしても止まらないが、jobId は state なので
  // 失われる。実行中を引き当てて進捗へ戻れるようにする (これが無いと
  // 「走査中なのに『まだ走査していません』と出る」状態になる)。
  useEffect(() => {
    let cancelled = false
    api.latestScan(connectionId, bucket, prefix)
      .then(job => {
        if (cancelled || !job) return
        if (job.status === 'queued' || job.status === 'running') {
          // 実行中は result が null なので parse しない。
          setJobId(job.id)
          setRunning(true)
          if (job.progress && job.progress.kind === 'count') setScanned(job.progress.done)
          return
        }
        setResult(ScanResultSchema.parse(job.result))
        setScannedAt(job.finishedAt ?? null)
      })
      .catch(() => {})
      .finally(() => { if (!cancelled) setLoaded(true) })
    return () => { cancelled = true }
  }, [connectionId, bucket, prefix])

  // 実行中だけポーリングする。終端状態で止める。
  useEffect(() => {
    if (jobId === null || !running) return
    const tick = (): void => {
      api.getJob(jobId).then(job => {
        if (job.progress && job.progress.kind === 'count') setScanned(job.progress.done)
        if (job.status === 'done') {
          const r = ScanResultSchema.parse(job.result)
          setResult(r)
          setScannedAt(job.finishedAt ?? null)
          setRunning(false)
          onResult?.(r)
        } else if (job.status === 'error') {
          setError(job.error ?? translate('scanModal.scanFailed'))
          setRunning(false)
        } else if (job.status === 'canceled') {
          setCanceled(true)
          setRunning(false)
        }
      }).catch(() => {})
    }
    timer.current = window.setInterval(tick, POLL_MS)
    tick()
    return () => { if (timer.current != null) window.clearInterval(timer.current) }
  }, [jobId, running, onResult])

  const start = useCallback(() => {
    setError(null)
    setCanceled(false)
    setScanned(0)
    setRunning(true)
    api.startScan(connectionId, bucket, prefix)
      .then(r => setJobId(r.jobId))
      .catch((e: Error) => { setError(e.message); setRunning(false) })
  }, [connectionId, bucket, prefix])

  const cancel = useCallback(() => {
    if (jobId !== null) api.cancelJob(jobId).catch(() => {})
  }, [jobId])

  // 走査の操作は内訳タブのときだけ下に出す (見積もりタブは自分の導線を持つ)。
  let footer = null
  if (tab === 'breakdown') {
    footer = running ? (
      <>
        <span className="scan-dialog-status">
          <span className="storage-pulse-dot" aria-hidden="true" />
          {translate('scanModal.scanning')}</span>
        <button type="button" className="button" onClick={cancel}>{translate('scanModal.cancel')}</button>
      </>
    ) : (
      <>
        {scannedAt && (
          <span className="scan-dialog-status">{translate('scanModal.scannedAt', { value0: fmtCacheAge(new Date(scannedAt)) })}</span>
        )}
        {result ? (
          <button type="button" className="button" onClick={start}>
            <RefreshCw size={14} aria-hidden="true" />
            {translate('scanModal.scanAgain')}</button>
        ) : (
          <button type="button" className="button primary" onClick={start}>{translate('common.scan')}</button>
        )}
      </>
    )
  }

  return (
    <Dialog
      title={translate('scanModal.directorySummary')}
      subtitle={`${bucket} / ${prefix || translate('scanModal.bucketRoot')}`}
      onClose={onClose}
      closeLabel={translate('common.close')}
      size="wide"
      // タブや走査の前後で高さが変わっても、タブとボタンの位置が動かないよう上端をそろえる。
      className="scan-dialog"
      // 集計を見るだけのダイアログなので、背景のクリックでも閉じる。
      closesOnBackdropClick
      footer={footer}
    >
      <div className="dialog-body">
        {/* 「配下に何が何 TB あるか」を見ている文脈は、そのまま「で、どこへ
            移すか」につながる。新しい導線を作らずこのダイアログを広げる
            (spec: 2026-08-22-transfer-estimate-design.md)。 */}
        <div className="tabs scan-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            id="scan-tab-breakdown"
            aria-selected={tab === 'breakdown'}
            aria-controls="scan-panel-breakdown"
            className="tab"
            onClick={() => setTab('breakdown')}
          >
            {translate('common.breakdown')}</button>
          <button
            type="button"
            role="tab"
            id="scan-tab-estimate"
            aria-selected={tab === 'estimate'}
            aria-controls="scan-panel-estimate"
            className="tab"
            onClick={() => setTab('estimate')}
          >
            {translate('scanModal.transferEstimate')}</button>
        </div>

        {tab === 'estimate' ? (
          <div role="tabpanel" id="scan-panel-estimate" aria-labelledby="scan-tab-estimate">
            {/* タブを切り替えるたびにマウントし直す = 取り直す。走査を終えた
                直後に開いても古い結果が出ない。DB を読むだけなので軽い。 */}
            <EstimatePanel
              connectionId={connectionId}
              bucket={bucket}
              prefix={prefix}
              onStartScan={() => { start(); setTab('breakdown') }}
            />
          </div>
        ) : (
          <div
            role="tabpanel"
            id="scan-panel-breakdown"
            aria-labelledby="scan-tab-breakdown"
            className="scan-panel"
          >
            {/* 走査中も結果も同じ枠。完了時にレイアウトが飛ばない。 */}
            {running && (
              <>
                <div className="scan-figures">
                  <div className="scan-figure">
                    <span className="muted">{translate('scanModal.scanned')}</span>
                    <span className="scan-figure-value">
                      {fmtCount(scanned)}<small>{translate('common.items', { count: scanned })}</small>
                    </span>
                  </div>
                </div>
                <div className="storage-busy-track">
                  <div role="progressbar" aria-label={translate('scanModal.scanning2')} className="storage-busy-bar" />
                </div>
              </>
            )}

            {canceled && (
              <p className="notice">{translate('scanModal.canceledAfterCounting', { value0: fmtCount(scanned) })}</p>
            )}
            {error && <p className="notice error">{localizeMessage(error)}</p>}

            {/* 再走査は数分かかることがあるので、待つ間も前回の結果を薄くして残し、比べられるようにする。 */}
            {result && running && (
              <section className="scan-previous" aria-label={translate('scanModal.previousResult')}>
                <p className="scan-previous-title">
                  {translate('scanModal.previousResult')}
                  {scannedAt && <span className="muted"> · {translate('scanModal.scannedAt', { value0: fmtCacheAge(new Date(scannedAt)) })}</span>}
                </p>
                <ScanResultView result={result} />
              </section>
            )}
            {result && !running && <ScanResultView result={result} />}

            {loaded && !result && !running && !error && !canceled && (
              <p className="state-message">{translate('scanModal.notScannedYet')}</p>
            )}
          </div>
        )}
      </div>
    </Dialog>
  )
}
