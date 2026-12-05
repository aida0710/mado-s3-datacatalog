import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ScanSummary } from './ScanSummary'
import type { DirectoryScan } from './useDirectoryScan'

const RESULT = {
  objectCount: 200000, totalBytes: 851893405098712,
  children: [], extensions: [], partial: false,
}

type SummaryScan = Pick<DirectoryScan, 'result' | 'scannedAt' | 'running' | 'scannedCount' | 'error'>

function scanOf(overrides: Partial<SummaryScan>): SummaryScan {
  return { result: null, scannedAt: null, running: false, scannedCount: 0, error: null, ...overrides }
}

function renderSummary(overrides: Partial<SummaryScan>, { canStartScan = true, onOpen = () => {} } = {}) {
  return render(<ScanSummary scan={scanOf(overrides)} canStartScan={canStartScan} onOpen={onOpen} />)
}

describe('ScanSummary', () => {
  // 走査済みなら押さなくても数字が見える。ここが Σ ボタンからの主な改善点。
  it('走査済みなら件数とサイズをその場に出す', () => {
    renderSummary({ result: RESULT })
    expect(screen.getByText(/200,000/)).toBeInTheDocument()
    expect(screen.getByText(/TiB/)).toBeInTheDocument()
  })

  // 帯は flex で項目の間を空けるので、件数と「件」が別の項目だと「200,000 件」と離れて見える。
  it('件数と「件」は離さずに 1 つの項目として並べる', () => {
    renderSummary({ result: RESULT })
    expect(screen.getByText('200,000').parentElement).toHaveTextContent(/^200,000件 \/$/)
  })

  it('走査済みなら、いつの数字かを添え、正確な日時は title に出す', () => {
    renderSummary({ result: RESULT, scannedAt: '2026-08-18T07:00:00.000Z' })
    const time = screen.getByText(/に走査$/)
    expect(time).toHaveAttribute('dateTime', '2026-08-18T07:00:00.000Z')
    expect(time).toHaveAttribute('title', expect.stringContaining('2026'))
  })

  it('走査済みなら内訳を開ける', async () => {
    const onOpen = vi.fn()
    renderSummary({ result: RESULT }, { onOpen })
    await userEvent.click(screen.getByRole('button', { name: '内訳' }))
    expect(onOpen).toHaveBeenCalledTimes(1)
  })

  it('未走査なら集計を促す', async () => {
    const onOpen = vi.fn()
    renderSummary({}, { onOpen })
    await userEvent.click(screen.getByRole('button', { name: '配下を集計する' }))
    expect(onOpen).toHaveBeenCalledTimes(1)
  })

  it('走査を始められないときに未走査なら、何も出さない', () => {
    const { container } = renderSummary({}, { canStartScan: false })
    expect(container).toBeEmptyDOMElement()
  })

  it('partial なら、数字の後に途中までと書き、何件まで数えたかは title に出す', () => {
    renderSummary({ result: { ...RESULT, partial: true } })
    expect(screen.getByText('（途中まで）')).toHaveAttribute('title', expect.stringContaining('200,000件まで数えた'))
  })

  it('初めての走査が失敗したら、失敗を出し、押せば理由を見に開ける', async () => {
    const onOpen = vi.fn()
    renderSummary({ error: 'storage service error' }, { onOpen })
    await userEvent.click(screen.getByRole('button', { name: '配下の走査に失敗しました' }))
    expect(onOpen).toHaveBeenCalledTimes(1)
  })

  // 数字だけだと、再走査が失敗して古い数字のままなことに気づけない。
  it('再走査が失敗しても、前回の結果を出したまま、再走査に失敗したと添える', () => {
    renderSummary({ result: RESULT, error: 'storage service error' })
    expect(screen.getByText(/200,000/)).toBeInTheDocument()
    expect(screen.getByText('再走査に失敗')).toBeInTheDocument()
    expect(screen.queryByText('配下の走査に失敗しました')).toBeNull()
  })

  it('失敗していなければ、再走査の失敗は添えない', () => {
    renderSummary({ result: RESULT })
    expect(screen.queryByText('再走査に失敗')).toBeNull()
  })
})

describe('走査中', () => {
  it('走査中は何件まで数えたかを出し、押せば開ける', async () => {
    const onOpen = vi.fn()
    renderSummary({ running: true, scannedCount: 1500 }, { onOpen })
    await userEvent.click(screen.getByRole('button', { name: '配下を走査中… 1,500件' }))
    expect(onOpen).toHaveBeenCalledTimes(1)
  })

  it('前回の結果があっても走査中を優先して伝える', () => {
    renderSummary({ result: RESULT, running: true })
    expect(screen.getByRole('button', { name: /走査中/ })).toBeInTheDocument()
  })
})
