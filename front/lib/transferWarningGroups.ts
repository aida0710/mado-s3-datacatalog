// 移送の見積もりの注意を、画面での重さごとに分ける。
// どの候補にも同じ説明が付くと注意の印に見慣れて、移送が成り立たない注意 (容量不足) を見落とすため。

import type { EstimateWarning } from './api/types'

export interface TransferWarningGroups {
  /** 移送そのものが成り立たない注意。行に赤い札を出し、開いた中でも先頭に置く。 */
  blocking: EstimateWarning[]
  /** この移送の条件 (件数・平均サイズ・移動元のクラス・単価の欠け) で出る注意。件数を行に出す。 */
  cautions: EstimateWarning[]
  /** 移動先のクラスやプロバイダならいつも出る説明。件数に数えず、開いた中に分けて出す。 */
  classNotes: EstimateWarning[]
}

const WARNING_GROUP = {
  capacity: 'blocking',
  ratesUnavailable: 'cautions',
  smallObjects: 'cautions',
  objectOverhead: 'cautions',
  sourceArchiveRestore: 'cautions',
  minDuration: 'classNotes',
  retrievalCost: 'classNotes',
  archiveRetrievalTime: 'classNotes',
  wasabiPolicy: 'classNotes',
  proxyRate: 'classNotes',
  manualRate: 'classNotes',
} as const satisfies Record<EstimateWarning['code'], keyof TransferWarningGroups>

export function groupTransferWarnings(warnings: EstimateWarning[]): TransferWarningGroups {
  const groups: TransferWarningGroups = { blocking: [], cautions: [], classNotes: [] }
  for (const warning of warnings) groups[WARNING_GROUP[warning.code]].push(warning)
  return groups
}
