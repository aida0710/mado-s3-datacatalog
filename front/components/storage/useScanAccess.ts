import { use } from 'react'
import { ConnectionContext } from '../../lib/connectionContext'
import { useHasPermission } from '../../lib/useHasPermission'
import { translateInternalPermission } from '../../i18n/translateInternalPermission'
import { translate } from '../../i18n/translate'

/** 配下の走査を始める API (POST /storage/:id/scan) と中止する API (POST /jobs/:id/cancel) が求める権限。 */
const SCAN_PERMISSION = 'jobs:operate'

export interface ScanAccess {
  /** 走査を始められない理由の文。始められるなら null。 */
  startBlockedReason: string | null
  /** 走っている走査を中止できるか。 */
  canCancel: boolean
}

/**
 * 今の接続と自分の権限で、配下の走査を始められるか・中止できるか。
 * 理由は、接続が許可していないのか自分に権限が無いのかで分ける。どちらも「接続が許可していない」と書くと、
 * 権限を持つ人に頼めば済むことが伝わらない。
 */
export function useScanAccess(): ScanAccess {
  // Storage の画面では StoragePage が接続を context に入れている。無いとき (部品だけを描くテスト) は許可として扱う。
  const scanEnabled = use(ConnectionContext)?.scanEnabled ?? true
  const canOperateJobs = useHasPermission(SCAN_PERMISSION)
  const startBlockedReason = !scanEnabled
    ? translate('common.directoryScansAreNotAllowed')
    : !canOperateJobs
      ? translate('scanModal.scanRequiresPermission', { value0: translateInternalPermission(SCAN_PERMISSION) })
      : null
  return { startBlockedReason, canCancel: canOperateJobs }
}
