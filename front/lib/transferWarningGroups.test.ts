import { describe, expect, it } from 'vitest'
import { groupTransferWarnings } from './transferWarningGroups'

describe('groupTransferWarnings', () => {
  it('容量不足は移送を止める注意に、クラスの説明は件数に数えない説明に分ける', () => {
    const groups = groupTransferWarnings([
      { code: 'minDuration', days: 90 },
      { code: 'wasabiPolicy' },
      { code: 'manualRate' },
      { code: 'smallObjects', averageObjectBytes: 1024, minimumBillableBytes: 131072 },
      { code: 'capacity', capacityBytes: 20, requiredBytes: 84 },
    ])
    expect(groups.blocking.map(warning => warning.code)).toEqual(['capacity'])
    expect(groups.cautions.map(warning => warning.code)).toEqual(['smallObjects'])
    expect(groups.classNotes.map(warning => warning.code)).toEqual(['minDuration', 'wasabiPolicy', 'manualRate'])
  })
})
