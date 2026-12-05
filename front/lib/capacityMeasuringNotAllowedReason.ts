import type { Connection } from './api/types'
import { translate } from '../i18n/translate'

/**
 * この接続で容量を計測できない理由。計測できれば null。メトリクス集計は配下の走査を使うので、走査の許可を先に見る。
 * 容量メトリクスの画面の帯と、その画面へのリンクを出すかどうかを、同じ判断にそろえるために共有する。
 */
export function capacityMeasuringNotAllowedReason(
  connection: Pick<Connection, 'scanEnabled' | 'capacityMetricsEnabled'>,
): string | null {
  if (!connection.scanEnabled) return translate('common.directoryScansAreNotAllowed')
  if (connection.capacityMetricsEnabled === false) return translate('capacityMetricsPage.capacityScansAreNotAllowed')
  return null
}
