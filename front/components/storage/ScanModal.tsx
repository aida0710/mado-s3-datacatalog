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

import { useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { SCAN_CHILDREN_LIMIT, type ScanResult } from '../../lib/api/types'
import { fmtCacheAge, fmtCount, fmtSize } from '../../lib/format'
import { Dialog } from '@mado/design-system/react'
import { EstimatePanel } from './EstimatePanel'
import { ShareBar } from './ShareBar'
import type { DirectoryScan } from './useDirectoryScan'
import type { ScanAccess } from './useScanAccess'
import { localizeMessage } from '../../i18n/localizeMessage'
import { useLocale } from '../../i18n/useLocale'
import { translate } from '../../i18n/translate'

interface Props {
  connectionId: string
  bucket: string
  prefix: string
  /** 一覧 (StorageBrowser) が見張っている走査。ダイアログを閉じても見張りは続き、帯の要約も同じ状態を見る。 */
  scan: DirectoryScan
  /** 走査を始められるか・中止できるか (useScanAccess)。始められなければ走査の操作を出さず、理由を書く。 */
  scanAccess: ScanAccess
  onClose: () => void
}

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

/** 内訳タブの下の帯。走査中は進み具合と (許可されていれば) 中止、それ以外は走査した日時と、走査のボタンか走査できない理由。 */
function ScanFooter({ scan, scanAccess }: { scan: DirectoryScan; scanAccess: ScanAccess }) {
  useLocale()
  const { result, scannedAt, running, start, cancel } = scan
  if (running) {
    return (
      <>
        <span className="scan-dialog-status">
          <span className="storage-pulse-dot" aria-hidden="true" />
          {translate('scanModal.scanning')}</span>
        {scanAccess.canCancel && (
          <button type="button" className="button" onClick={cancel}>{translate('scanModal.cancel')}</button>
        )}
      </>
    )
  }
  return (
    <>
      {scannedAt && (
        <span className="scan-dialog-status">{translate('scanModal.scannedAt', { value0: fmtCacheAge(new Date(scannedAt)) })}</span>
      )}
      {/* 走査済みの結果は読めるようにしたまま、走査を始められないときは始める操作の代わりに理由を出す。
          押してから API に断られるのでは、何ができないのかが後から分かる。前の走査が失敗していても同じ。 */}
      {scanAccess.startBlockedReason !== null ? (
        <span className="scan-dialog-status">{scanAccess.startBlockedReason}</span>
      ) : result ? (
        <button type="button" className="button" onClick={start}>
          <RefreshCw size={14} aria-hidden="true" />
          {translate('scanModal.scanAgain')}</button>
      ) : (
        <button type="button" className="button primary" onClick={start}>{translate('common.scan')}</button>
      )}
    </>
  )
}

/** 走査の失敗。前に成功した結果があれば、出しているのはその結果だと添える。理由は API の文をそのまま出す。 */
function ScanFailureNotice({ error, hasPreviousResult }: { error: string; hasPreviousResult: boolean }) {
  useLocale()
  if (!hasPreviousResult) return <p className="notice error">{localizeMessage(error)}</p>
  return (
    <p className="notice error">
      <span>
        {translate('scanModal.rescanFailedShowingPreviousResult')}
        <span className="notice-detail">{localizeMessage(error)}</span>
      </span>
    </p>
  )
}

export function ScanModal({ bucket, prefix, scan, scanAccess, connectionId, onClose }: Props) {
  useLocale()
  const [tab, setTab] = useState<'breakdown' | 'estimate'>('breakdown')
  const { loaded, result, scannedAt, running, scannedCount, error, canceled, start } = scan

  // 走査の操作は内訳タブのときだけ下に出す (見積もりタブは自分の導線を持つ)。
  const footer = tab === 'breakdown' && (
    <ScanFooter scan={scan} scanAccess={scanAccess} />
  )

  return (
    <Dialog
      title={translate('scanModal.directorySummary')}
      subtitle={`${bucket} / ${prefix || translate('common.bucketRoot')}`}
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

        {/* 失敗は両方のタブに出す。見積もりも前回の成功の結果から出すので、内訳と同じく前回の結果だと分かるようにする。 */}
        {error && <ScanFailureNotice error={error} hasPreviousResult={result !== null} />}

        {tab === 'estimate' ? (
          <div role="tabpanel" id="scan-panel-estimate" aria-labelledby="scan-tab-estimate">
            {/* タブを切り替えるたびにマウントし直す = 取り直す。走査を終えた
                直後に開いても古い結果が出ない。DB を読むだけなので軽い。 */}
            <EstimatePanel
              connectionId={connectionId}
              bucket={bucket}
              prefix={prefix}
              scanStart={scanAccess.startBlockedReason === null
                ? { start: () => { start(); setTab('breakdown') } }
                : { blockedReason: scanAccess.startBlockedReason }}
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
                      {fmtCount(scannedCount)}<small>{translate('common.items', { count: scannedCount })}</small>
                    </span>
                  </div>
                </div>
                <div className="storage-busy-track">
                  <div role="progressbar" aria-label={translate('scanModal.scanning2')} className="storage-busy-bar" />
                </div>
              </>
            )}

            {canceled && (
              <p className="notice">
                {scannedCount > 0
                  ? translate('scanModal.canceledAfterCounting', { value0: fmtCount(scannedCount) })
                  : translate('scanModal.canceled')}
              </p>
            )}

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

            {/* 走査できない理由は下の帯に出す。 */}
            {loaded && !result && !running && !error && !canceled && (
              <p className="state-message">{translate('scanModal.notScannedYet')}</p>
            )}
          </div>
        )}
      </div>
    </Dialog>
  )
}
