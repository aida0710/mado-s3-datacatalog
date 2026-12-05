// 一覧のキャッシュの帯の右端に出す、配下の集計の要約。
//
// もとは Σ ボタンだったが、押すまで何も分からなかった。4 分かけて数えた
// 結果がボタンの向こうに隠れているのはもったいないので、走査済みなら
// 数字をその場に出す。未走査のときだけ誘い文句になる。
//
// 帯の左の「いつ取得した一覧か」と並ぶので、集計にも走査した日時を添える。
// 添えないと、3 日前の集計でも今の値に読める。

import { fmtCacheAge, fmtCount, fmtDateTime, fmtSize } from '../../lib/format'
import type { DirectoryScan } from './useDirectoryScan'
import { useMinuteTick } from './useMinuteTick'
import { useLocale } from '../../i18n/useLocale'
import { translate } from '../../i18n/translate'

interface Props {
  scan: Pick<DirectoryScan, 'result' | 'scannedAt' | 'running' | 'scannedCount' | 'error'>
  /** 走査を始められるか (useScanAccess)。始められなければ集計を誘わず、走査済みの結果だけを出す。 */
  canStartScan: boolean
  /** 内訳ダイアログを開く。 */
  onOpen: () => void
}

export function ScanSummary({ scan, canStartScan, onOpen }: Props) {
  useLocale()
  // 走査した日時の相対表示 (「3日前」) を、開いたままでも古くしない。
  useMinuteTick()
  const { result, scannedAt, running, scannedCount, error } = scan

  // 走査中は前回の結果より現在の状態を優先して伝える。数えた件数も出し、進んでいることを見せる。
  if (running) {
    return (
      <button type="button" className="link-button scan-summary-running" onClick={onOpen}>
        <span className="storage-pulse-dot" aria-hidden="true" />
        {translate('scanSummary.scanningDirectory', { value0: fmtCount(scannedCount), count: scannedCount })}
      </button>
    )
  }

  if (!result) {
    // 失敗した走査は、ダイアログを閉じていても帯で分かるようにする。理由はダイアログに出す。
    if (error) {
      return (
        <button type="button" className="link-button scan-summary-failed" onClick={onOpen}>
          {translate('scanSummary.scanFailed')}</button>
      )
    }
    if (!canStartScan) return null
    return (
      <button type="button" className="link-button" onClick={onOpen}>
        {translate('scanSummary.summarizeDirectory')}</button>
    )
  }

  return (
    <span className="scan-summary">
      {translate('scanSummary.directoryContents')}{' '}
      {/* 件数と「件」の間は空ける言語だけが空ける (英語の文は先頭に空白を持つ)。帯は flex で項目の間を空けるので、
          件数と単位は 1 つの項目にまとめる。 */}
      <span>
        <strong className="mono">{fmtCount(result.objectCount)}</strong>{translate('common.items2', { count: result.objectCount })}
      </span>{' '}
      <strong className="mono">{fmtSize(result.totalBytes)}</strong>
      {result.partial && (
        <span
          className="scan-summary-partial"
          title={translate('scanModal.partialAfterCounting', { value0: fmtCount(result.objectCount) })}
        >
          {translate('scanSummary.partialSummary')}
        </span>
      )}
      {scannedAt && (
        <time className="scan-summary-at" dateTime={scannedAt} title={fmtDateTime(scannedAt)}>
          {translate('scanModal.scannedAt', { value0: fmtCacheAge(new Date(scannedAt), new Date(), { compact: true }) })}
        </time>
      )}
      {/* 数字は前回成功した走査のもの。そのあとの再走査が失敗したことを添え、理由は内訳のダイアログに出す。 */}
      {error && <span className="scan-summary-failed scan-summary-rescan-failed">{translate('scanSummary.rescanFailed')}</span>}
      <button type="button" className="link-button" onClick={onOpen}>{translate('common.breakdown')}</button>
    </span>
  )
}
