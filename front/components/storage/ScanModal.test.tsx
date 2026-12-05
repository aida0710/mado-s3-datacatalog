import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ScanModal } from './ScanModal'
import { useDirectoryScan } from './useDirectoryScan'
import type { ScanAccess } from './useScanAccess'
import { api } from '../../lib/api/client'
import { latestScanJobs } from '../../tests/latestScanJobs'

vi.mock('../../lib/api/client', () => ({
  api: {
    startScan: vi.fn(),
    getJob: vi.fn(),
    latestScan: vi.fn(),
    // Promise を返さないと ScanModal 側の .catch() で落ちる (unhandled error)。
    cancelJob: vi.fn().mockResolvedValue(undefined),
    estimate: vi.fn().mockResolvedValue(null),
  },
}))

const RESULT = {
  objectCount: 1234, totalBytes: 5_000_000_000,
  children: [{ name: 'sub/', objectCount: 1000, totalBytes: 4_000_000_000 }],
  extensions: [{ ext: '.tar', objectCount: 1234, totalBytes: 5_000_000_000 }],
  partial: false,
}

const mock = (fn: unknown): ReturnType<typeof vi.fn> => fn as ReturnType<typeof vi.fn>

beforeEach(() => vi.clearAllMocks())

const FULL_SCAN_ACCESS: ScanAccess = { startBlockedReason: null, canCancel: true }

/** 一覧と同じく、走査の見張りを持つ側からダイアログへ渡して描く。 */
function ScanDialog({ scanAccess = FULL_SCAN_ACCESS }: { scanAccess?: ScanAccess }) {
  const scan = useDirectoryScan('c1', 'b1', 'p/')
  return <ScanModal connectionId="c1" bucket="b1" prefix="p/" scan={scan} scanAccess={scanAccess} onClose={() => {}} />
}

describe('ScanModal', () => {
  it('保存済みの結果があれば開いた時点で出す', async () => {
    mock(api.latestScan).mockResolvedValue(latestScanJobs({ latestDone: {
      id: 1, status: 'done', result: RESULT, finishedAt: '2026-08-18T07:00:00.000Z',
    } }))
    const { container } = render(<ScanDialog />)
    await screen.findByText('オブジェクト')
    expect(container.querySelector('.scan-figures')?.textContent).toContain('1,234')
  })

  it('未走査なら実行を促す', async () => {
    mock(api.latestScan).mockResolvedValue(latestScanJobs({}))
    render(<ScanDialog />)
    expect(await screen.findByText(/まだ走査していません/)).toBeInTheDocument()
  })

  it('実行すると投入し、done になったら結果を出す', async () => {
    mock(api.latestScan).mockResolvedValue(latestScanJobs({}))
    mock(api.startScan).mockResolvedValue({ jobId: 9 })
    mock(api.getJob)
      .mockResolvedValueOnce({ id: 9, status: 'running', progress: { kind: 'count', done: 500 } })
      .mockResolvedValue({ id: 9, status: 'done', result: RESULT, finishedAt: null })

    const user = userEvent.setup()
    render(<ScanDialog />)
    await user.click(await screen.findByRole('button', { name: '走査する' }))

    expect(await screen.findByText(/500/)).toBeInTheDocument()
    await waitFor(
      () => expect(screen.getByText('オブジェクト')).toBeInTheDocument(),
      { timeout: 3000 },
    )
  })

  it('走査中はキャンセルできる', async () => {
    mock(api.latestScan).mockResolvedValue(latestScanJobs({}))
    mock(api.startScan).mockResolvedValue({ jobId: 9 })
    mock(api.getJob).mockResolvedValue({
      id: 9, status: 'running', progress: { kind: 'count', done: 1 },
    })

    const user = userEvent.setup()
    render(<ScanDialog />)
    await user.click(await screen.findByRole('button', { name: '走査する' }))
    await user.click(await screen.findByRole('button', { name: '中止' }))
    expect(api.cancelJob).toHaveBeenCalledWith(9)
  })

  it('中止したら何件まで数えたかを出し、「まだ走査していません」は出さない', async () => {
    mock(api.latestScan).mockResolvedValue(latestScanJobs({}))
    mock(api.startScan).mockResolvedValue({ jobId: 9 })
    mock(api.getJob)
      .mockResolvedValueOnce({ id: 9, status: 'running', progress: { kind: 'count', done: 115000 } })
      .mockResolvedValue({ id: 9, status: 'canceled', progress: { kind: 'count', done: 115000 }, result: null })
    const user = userEvent.setup()
    render(<ScanDialog />)
    await user.click(await screen.findByRole('button', { name: '走査する' }))

    expect(await screen.findByText('115,000件まで数えたところで中止しました。', {}, { timeout: 3000 })).toBeInTheDocument()
    expect(screen.queryByText(/まだ走査していません/)).toBeNull()
  })

  // 「0件まで数えたところで」は誤りではないが、何も数えていないなら中止したことだけを書く。
  it('1 件も数えずに中止したら、中止したことだけを出す', async () => {
    mock(api.latestScan).mockResolvedValue(latestScanJobs({}))
    mock(api.startScan).mockResolvedValue({ jobId: 9 })
    mock(api.getJob).mockResolvedValue({ id: 9, status: 'canceled', progress: null, result: null })
    const user = userEvent.setup()
    render(<ScanDialog />)
    await user.click(await screen.findByRole('button', { name: '走査する' }))

    expect(await screen.findByText('走査を中止しました。')).toBeInTheDocument()
    expect(screen.queryByText(/まで数えたところで/)).toBeNull()
  })

  it('再走査の間も、前回の結果を残して進み具合と並べる', async () => {
    mock(api.latestScan).mockResolvedValue(latestScanJobs({ latestDone: {
      id: 1, status: 'done', result: RESULT, finishedAt: '2026-08-18T07:00:00.000Z',
    } }))
    mock(api.startScan).mockResolvedValue({ jobId: 9 })
    mock(api.getJob).mockResolvedValue({ id: 9, status: 'running', progress: { kind: 'count', done: 200 } })
    const user = userEvent.setup()
    render(<ScanDialog />)
    await user.click(await screen.findByRole('button', { name: '再走査' }))

    expect(await screen.findByText('走査済み')).toBeInTheDocument()
    const previous = screen.getByRole('region', { name: '前回の結果' })
    expect(previous).toHaveTextContent('1,234')
    expect(previous).toHaveTextContent('sub/')
  })

  it('partial なら、何件まで数えたかを添えて断りを出す', async () => {
    mock(api.latestScan).mockResolvedValue(latestScanJobs({ latestDone: {
      id: 1, status: 'done', result: { ...RESULT, partial: true }, finishedAt: null,
    } }))
    render(<ScanDialog />)
    expect(await screen.findByText('1,234件まで数えたところでエラーが出たため、集計は途中までです。')).toBeInTheDocument()
  })

  // 1 件も数えずに失敗した走査は、API がジョブの失敗にする。0 件の結果として見せない。
  it('走査が失敗したら API の文をそのまま出し、0 件の結果は出さない', async () => {
    mock(api.latestScan).mockResolvedValue(latestScanJobs({}))
    mock(api.startScan).mockResolvedValue({ jobId: 9 })
    mock(api.getJob).mockResolvedValue({
      id: 9, status: 'error', result: null,
      error: 'the scan stopped before counting any object: storage service error',
    })
    const user = userEvent.setup()
    render(<ScanDialog />)
    await user.click(await screen.findByRole('button', { name: '走査する' }))
    expect(await screen.findByText('the scan stopped before counting any object: storage service error')).toBeInTheDocument()
    expect(screen.queryByText('オブジェクト')).toBeNull()
  })
})

describe('再走査の失敗', () => {
  const FAILED = { id: 2, status: 'error' as const, result: null, error: 'storage service error', finishedAt: '2026-08-18T08:00:00.000Z' }

  // 開き直しても、同じ画面で失敗したときと同じく、前回の結果と失敗の理由を両方出す。
  it('前回の結果を出したまま、それが前回の結果であることと失敗の理由を添える', async () => {
    mock(api.latestScan).mockResolvedValue(latestScanJobs({
      latestDone: { id: 1, status: 'done', result: RESULT, finishedAt: '2026-08-18T07:00:00.000Z' },
      latestFailure: FAILED,
    }))
    const { container } = render(<ScanDialog />)
    expect(await screen.findByText('再走査に失敗しました。表示しているのは前回の結果です。')).toBeInTheDocument()
    expect(screen.getByText('storage service error')).toBeInTheDocument()
    expect(container.querySelector('.scan-figures')?.textContent).toContain('1,234')
    expect(screen.getByRole('button', { name: '再走査' })).toBeInTheDocument()
  })

  // 見積もりも前回の成功の結果から出すので、内訳タブと同じ断りを出す。
  it('見積もりタブにも同じ断りを出す', async () => {
    mock(api.latestScan).mockResolvedValue(latestScanJobs({
      latestDone: { id: 1, status: 'done', result: RESULT, finishedAt: null },
      latestFailure: FAILED,
    }))
    mock(api.estimate).mockResolvedValue(null)
    const user = userEvent.setup()
    render(<ScanDialog />)
    await user.click(await screen.findByRole('tab', { name: '移送の見積もり' }))
    expect(screen.getByText('再走査に失敗しました。表示しているのは前回の結果です。')).toBeInTheDocument()
    expect(screen.getByText('storage service error')).toBeInTheDocument()
  })

  it('前回の結果が無ければ、失敗の理由だけを出す', async () => {
    mock(api.latestScan).mockResolvedValue(latestScanJobs({ latestFailure: FAILED }))
    render(<ScanDialog />)
    expect(await screen.findByText('storage service error')).toBeInTheDocument()
    expect(screen.queryByText(/前回の結果です/)).toBeNull()
    expect(screen.getByRole('button', { name: '走査する' })).toBeInTheDocument()
  })
})

describe('刷新後の表示', () => {
  it('拡張子別の内訳も出す (API が返しているのに捨てていた)', async () => {
    mock(api.latestScan).mockResolvedValue(latestScanJobs({ latestDone: {
      id: 1, status: 'done', result: RESULT, finishedAt: '2026-08-18T07:00:00.000Z',
    } }))
    render(<ScanDialog />)
    expect(await screen.findByText('.tar')).toBeInTheDocument()
  })

  // 行の合計が全体と合うように、サブディレクトリに入らない直下のファイルを行にする。
  it('サブディレクトリの表に直下のファイルの行を足し、割合は全体を分母にする', async () => {
    mock(api.latestScan).mockResolvedValue(latestScanJobs({ latestDone: {
      id: 1, status: 'done', result: RESULT, finishedAt: null,
    } }))
    render(<ScanDialog />)
    const rootFiles = (await screen.findByText('直下のファイル')).closest('tr')!
    expect(rootFiles).toHaveTextContent('234')
    expect(rootFiles).toHaveTextContent('20.0%')
    expect(screen.getByText('sub/').closest('tr')).toHaveTextContent('80.0%')
  })

  it('拡張子が上位に入りきらなければ、残りを 1 行にまとめる', async () => {
    mock(api.latestScan).mockResolvedValue(latestScanJobs({ latestDone: {
      id: 1, status: 'done', finishedAt: null,
      result: { ...RESULT, extensions: [{ ext: '.tar', objectCount: 1000, totalBytes: 4_500_000_000 }] },
    } }))
    render(<ScanDialog />)
    const others = (await screen.findByText('そのほかの拡張子')).closest('tr')!
    expect(others).toHaveTextContent('10.0%')
  })

  it('件数とサイズを別々の見出しで出す', async () => {
    mock(api.latestScan).mockResolvedValue(latestScanJobs({ latestDone: {
      id: 1, status: 'done', result: RESULT, finishedAt: null,
    } }))
    render(<ScanDialog />)
    expect(await screen.findByText('オブジェクト')).toBeInTheDocument()
    expect(screen.getByText('合計サイズ')).toBeInTheDocument()
  })

  // 走査中と結果で骨格を保つ。完了時にレイアウトが飛ばないようにする。
  it('走査中も同じ figure 枠に数字を出す', async () => {
    mock(api.latestScan).mockResolvedValue(latestScanJobs({}))
    mock(api.startScan).mockResolvedValue({ jobId: 9 })
    mock(api.getJob).mockResolvedValue({
      id: 9, status: 'running', progress: { kind: 'count', done: 112000 },
    })
    const user = userEvent.setup()
    const { container } = render(<ScanDialog />)
    await user.click(await screen.findByRole('button', { name: '走査する' }))
    expect(await screen.findByText('走査済み')).toBeInTheDocument()
    expect(container.querySelector('.scan-figures')).not.toBeNull()
  })
})

describe('リロード後の再接続', () => {
  // 走査はサーバー側 (worker) で走り続ける。リロードで jobId を失っても
  // 実行中のジョブを引き当てて進捗に戻れること。
  it('開いた時点で実行中なら、そのまま進捗を出す', async () => {
    mock(api.latestScan).mockResolvedValue(latestScanJobs({ active: {
      id: 42, status: 'running', progress: { kind: 'count', done: 88000 }, result: null,
    } }))
    mock(api.getJob).mockResolvedValue({
      id: 42, status: 'running', progress: { kind: 'count', done: 92000 }, result: null,
    })
    render(<ScanDialog />)
    expect(await screen.findByText('走査済み')).toBeInTheDocument()
    expect(await screen.findByRole('button', { name: '中止' })).toBeInTheDocument()
    // 走査する ボタンは出ない (二重投入の入口を作らない)
    expect(screen.queryByRole('button', { name: '走査する' })).toBeNull()
  })

  it('実行中の結果は parse しない (result が null なので)', async () => {
    mock(api.latestScan).mockResolvedValue(latestScanJobs({ active: {
      id: 42, status: 'queued', progress: null, result: null,
    } }))
    mock(api.getJob).mockResolvedValue({ id: 42, status: 'queued', progress: null, result: null })
    render(<ScanDialog />)
    expect(await screen.findByText('走査済み')).toBeInTheDocument()
  })
})

describe('ScanModal — 移送の見積もりタブ', () => {
  it('既定は内訳タブ (見積もりは引かない)', async () => {
    mock(api.latestScan).mockResolvedValue(latestScanJobs({ latestDone: {
      id: 1, status: 'done', result: RESULT, finishedAt: null,
    } }))
    render(<ScanDialog />)
    await screen.findByText('オブジェクト')
    expect(api.estimate).not.toHaveBeenCalled()
  })

  it('タブを開くと同じ場所の見積もりを引く', async () => {
    mock(api.latestScan).mockResolvedValue(latestScanJobs({ latestDone: {
      id: 1, status: 'done', result: RESULT, finishedAt: null,
    } }))
    mock(api.estimate).mockResolvedValue(null)

    const user = userEvent.setup()
    render(<ScanDialog />)
    await user.click(await screen.findByRole('tab', { name: '移送の見積もり' }))

    await waitFor(() => expect(api.estimate).toHaveBeenCalledWith('c1', 'b1', 'p/'))
    // 内訳側の走査ボタンは隠れる (パネルごと切り替わる)。
    expect(screen.queryByRole('button', { name: '再走査' })).toBeNull()
  })

  // 同じ「走査する」が、見積もりタブでは内訳タブへ移るだけ、という食い違いを作らない。
  it('見積もりタブの「走査する」で走査が始まり、内訳タブに進み具合が出る', async () => {
    mock(api.latestScan).mockResolvedValue(latestScanJobs({}))
    mock(api.estimate).mockResolvedValue(null)
    mock(api.startScan).mockResolvedValue({ jobId: 9 })
    mock(api.getJob).mockResolvedValue({ id: 9, status: 'running', progress: { kind: 'count', done: 700 } })

    const user = userEvent.setup()
    render(<ScanDialog />)
    await user.click(await screen.findByRole('tab', { name: '移送の見積もり' }))
    await user.click(await screen.findByRole('button', { name: '走査する' }))

    expect(api.startScan).toHaveBeenCalledWith('c1', 'b1', 'p/')
    expect(await screen.findByRole('tab', { name: '内訳', selected: true })).toBeInTheDocument()
    expect(await screen.findByText('走査済み')).toBeInTheDocument()
  })
})

describe('走査を始められないとき', () => {
  const blocked: ScanAccess = { startBlockedReason: '始められない理由', canCancel: false }

  it('未走査なら、走査する代わりに始められない理由を書く', async () => {
    mock(api.latestScan).mockResolvedValue(latestScanJobs({}))
    render(<ScanDialog scanAccess={blocked} />)
    expect(await screen.findByText('始められない理由')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '走査する' })).toBeNull()
  })

  // 走査が失敗していても、なぜ走査し直せないのかを出す。理由が無いと、走査のボタンが無いことしか分からない。
  it('前の走査が失敗していても、走査する代わりに始められない理由を書く', async () => {
    mock(api.latestScan).mockResolvedValue(latestScanJobs({
      latestFailure: { id: 2, status: 'error', result: null, error: 'storage service error', finishedAt: null },
    }))
    render(<ScanDialog scanAccess={blocked} />)
    expect(await screen.findByText('storage service error')).toBeInTheDocument()
    expect(screen.getByText('始められない理由')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '走査する' })).toBeNull()
  })

  it('走査済みなら、結果を出したまま始められない理由を 1 回だけ書く', async () => {
    mock(api.latestScan).mockResolvedValue(latestScanJobs({
      latestDone: { id: 1, status: 'done', result: RESULT, finishedAt: null },
    }))
    render(<ScanDialog scanAccess={blocked} />)
    expect(await screen.findByText('始められない理由')).toBeInTheDocument()
    expect(screen.getAllByText('始められない理由')).toHaveLength(1)
    expect(screen.queryByRole('button', { name: '再走査' })).toBeNull()
  })

  it('ほかの人が始めた走査が走っていれば進み具合は出すが、中止できなければ中止のボタンを出さない', async () => {
    mock(api.latestScan).mockResolvedValue(latestScanJobs({ active: {
      id: 42, status: 'running', progress: { kind: 'count', done: 88000 }, result: null,
    } }))
    mock(api.getJob).mockResolvedValue({
      id: 42, status: 'running', progress: { kind: 'count', done: 92000 }, result: null,
    })
    render(<ScanDialog scanAccess={blocked} />)
    expect(await screen.findByText('走査済み')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '中止' })).toBeNull()
  })
})
