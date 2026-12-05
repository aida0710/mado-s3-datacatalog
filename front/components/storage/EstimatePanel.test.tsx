import { StrictMode } from 'react'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { EstimatePanel } from './EstimatePanel'
import { api } from '../../lib/api/client'
import { AuthContext } from '../../lib/auth-context'
import { SignedInAs } from '../../tests/SignedInAs'
import type { BuiltInRole } from '../../tests/authAsRole'
import { AUTH_FIXTURE } from '../../lib/auth-fixture'
import type { TransferCandidate, TransferEstimate } from '../../lib/api/types'

vi.mock('../../lib/api/client', () => ({
  api: { estimate: vi.fn(), refreshPricing: vi.fn(), getJob: vi.fn() },
}))

const GIB = 1024 ** 3

const MANUAL_FACTS: TransferEstimate['catalog']['manualFacts'] = {
  verifiedOn: '2026-08-22',
  notes: ['awsMinimumRetention', 'wasabiManualRates'],
  sources: ['https://aws.amazon.com/s3/pricing/', 'https://wasabi.com/pricing/faq'],
}

function candidate(over: Partial<TransferCandidate> = {}): TransferCandidate {
  return {
    connectionId: 'dst', name: 'archive-s3', provider: 'onprem',
    storageClass: null, storageClassLabel: null, sameConnection: false,
    durationSec: { optimistic: 3600 * 18, pessimistic: 3600 * 27 },
    upfront: { egress: 0, retrieval: 0, getRequests: 0, putRequests: 0, total: 0 },
    listingFailed: false,
    monthlyUsd: 0, billableBytes: 40 * 1024 * GIB, putRequestCount: 100000,
    avgObjectBytes: 310 * 1024 * 1024, warnings: [],
    ...over,
  }
}

function estimate(candidates: TransferCandidate[], over: Partial<TransferEstimate> = {}): TransferEstimate {
  return {
    source: {
      connectionId: 'src', name: 'onprem-s3', provider: 'onprem',
      storageClass: null, storageClassLabel: null,
    },
    scan: {
      objectCount: 137_757,
      totalBytes: 40 * 1024 * GIB,
      partial: false,
      scannedAt: '2026-08-22T01:00:00Z',
    },
    catalog: {
      asOf: '2026-08-22',
      awsPublishedAt: '2026-08-18T18:11:13Z',
      source: 'fetched',
      fetchedAt: '2026-08-22T00:00:00Z',
      stale: false,
      manualFacts: MANUAL_FACTS,
    },
    candidates,
    ...over,
  }
}

// 単価の更新 (pricing:refresh) は、組み込みのロールでは jobs:operate を持つ operator と admin ができる。
function renderPanel({ onStartScan = vi.fn(), role = 'operator' }: { onStartScan?: () => void; role?: BuiltInRole } = {}) {
  return {
    onStartScan,
    ...render(
      <SignedInAs role={role}>
        <EstimatePanel connectionId="src" bucket="b" prefix="d/" scanStart={{ start: onStartScan }} />
      </SignedInAs>,
    ),
  }
}

beforeEach(() => {
  vi.mocked(api.estimate).mockReset()
  vi.mocked(api.refreshPricing).mockReset()
  vi.mocked(api.getJob).mockReset()
})

describe('EstimatePanel', () => {
  it('走査済みなら候補が並ぶ', async () => {
    vi.mocked(api.estimate).mockResolvedValue(estimate([
      candidate(),
      candidate({
        connectionId: 'aws', name: 'aws-s3', provider: 'aws',
        storageClass: 'STANDARD', storageClassLabel: 'Standard',
        durationSec: { optimistic: 3600 * 13, pessimistic: 3600 * 20 },
        upfront: { egress: 0, retrieval: 0, getRequests: 0, putRequests: 4.53, total: 4.53 },
        monthlyUsd: 1043,
      }),
    ]))
    renderPanel()

    expect(await screen.findByText('archive-s3')).toBeInTheDocument()
    // AWS はストレージクラスを名前に添える。
    expect(screen.getByText('aws-s3 · Standard')).toBeInTheDocument()
    expect(screen.getByText('$1,043')).toBeInTheDocument()
    expect(screen.getByText('18〜27 時間')).toBeInTheDocument()
    expect(screen.getByText('13〜20 時間')).toBeInTheDocument()
  })

  it('途中までの走査なら、表の上に何件までの集計かを断る', async () => {
    const partial = estimate([candidate()])
    vi.mocked(api.estimate).mockResolvedValue({ ...partial, scan: { ...partial.scan, partial: true } })
    renderPanel()
    expect(await screen.findByText(/走査が137,757件まで数えたところで失敗したため/)).toBeInTheDocument()
    expect(screen.getByText('archive-s3')).toBeInTheDocument()
  })

  it('配下が空なら候補の表を出さない', async () => {
    const empty = estimate([candidate()])
    vi.mocked(api.estimate).mockResolvedValue({ ...empty, scan: { ...empty.scan, objectCount: 0, totalBytes: 0 } })
    renderPanel()
    expect(await screen.findByText('配下にオブジェクトが無いため、見積もるものがありません。')).toBeInTheDocument()
    expect(screen.queryByRole('table')).toBeNull()
  })

  it('走査していなければ、走査を始めるボタンを出す', async () => {
    vi.mocked(api.estimate).mockResolvedValue(null)
    const { onStartScan } = renderPanel()

    const button = await screen.findByRole('button', { name: '走査する' })
    await userEvent.click(button)
    expect(onStartScan).toHaveBeenCalled()
  })

  it('現在地は先頭に出て印が付く', async () => {
    vi.mocked(api.estimate).mockResolvedValue(estimate([
      candidate({ connectionId: 'cheap', name: 'cheap', monthlyUsd: 0 }),
      candidate({ connectionId: 'src', name: 'onprem-s3', sameConnection: true, monthlyUsd: 99 }),
    ]))
    renderPanel()

    await screen.findByText('onprem-s3')
    expect(screen.getByText('現在地')).toBeInTheDocument()
    // 月額が高くても現在地が先。
    const rows = screen.getAllByRole('button', { expanded: false })
    expect(rows[0]).toHaveTextContent('onprem-s3')
  })

  // 接続はクラスを 1 つしか持たないので、現在地への移送は今のまま置くことと同じ。
  it('現在地の行は所要時間と初期費用を出さず、今のまま置いた場合の月額だけを出す', async () => {
    vi.mocked(api.estimate).mockResolvedValue(estimate([
      candidate({ connectionId: 'src', name: 'onprem-s3', sameConnection: true, monthlyUsd: 99 }),
    ]))
    renderPanel()

    const row = (await screen.findByText('onprem-s3')).closest('tr')!
    expect(within(row).getByText('今のまま置いた場合')).toBeInTheDocument()
    expect(within(row).getAllByText('—')).toHaveLength(2)
    expect(within(row).getByText('$99.00')).toBeInTheDocument()
    await userEvent.click(within(row).getByRole('button', { expanded: false }))
    expect(screen.queryByText('移動元から出す (egress)')).toBeNull()
    expect(screen.getByText('課金対象 40.0 TiB')).toBeInTheDocument()
  })

  it('移動元のプロバイダ名を括弧で包まずに添える', async () => {
    vi.mocked(api.estimate).mockResolvedValue(estimate([candidate()]))
    renderPanel()
    expect(await screen.findByText(/^移動元 onprem-s3 · /)).toBeInTheDocument()
  })

  it('接続を管理できる人には、脚注の帯域設定の場所を Connections へのリンクにする', async () => {
    vi.mocked(api.estimate).mockResolvedValue(estimate([candidate()]))
    render(
      <AuthContext.Provider value={AUTH_FIXTURE}>
        <MemoryRouter>
          <EstimatePanel connectionId="src" bucket="b" prefix="d/" scanStart={{ start: vi.fn() }} />
        </MemoryRouter>
      </AuthContext.Provider>,
    )
    expect(await screen.findByRole('link', { name: 'Settings → Connections' })).toHaveAttribute('href', '/settings/connections')
  })

  it('残りは月額の安い順に並ぶ', async () => {
    vi.mocked(api.estimate).mockResolvedValue(estimate([
      candidate({ connectionId: 'a', name: 'expensive', monthlyUsd: 1000 }),
      candidate({ connectionId: 'b', name: 'cheap', monthlyUsd: 10 }),
      candidate({ connectionId: 'c', name: 'middle', monthlyUsd: 100 }),
    ]))
    renderPanel()

    await screen.findByText('cheap')
    const rows = screen.getAllByRole('button', { expanded: false })
    expect(rows.map(r => r.textContent)).toEqual([
      expect.stringContaining('cheap'),
      expect.stringContaining('middle'),
      expect.stringContaining('expensive'),
    ])
  })

  it('一覧を取れなかった接続は、安くても末尾に回して「接続できません」と出す', async () => {
    vi.mocked(api.estimate).mockResolvedValue(estimate([
      candidate({ connectionId: 'broken', name: 'broken-s3', monthlyUsd: 0, listingFailed: true }),
      candidate({ connectionId: 'paid', name: 'paid-s3', monthlyUsd: 50 }),
    ]))
    renderPanel()

    await screen.findByText('broken-s3')
    const rows = screen.getAllByRole('button', { expanded: false })
    expect(rows.map(row => row.textContent)).toEqual([expect.stringContaining('paid-s3'), expect.stringContaining('broken-s3')])
    expect(screen.getByText('broken-s3').closest('tr')).toHaveTextContent('接続できません')
  })

  it('プロバイダで候補を絞れて、現在地は絞っても残る', async () => {
    vi.mocked(api.estimate).mockResolvedValue(estimate([
      candidate({ connectionId: 'src', name: 'onprem-s3', sameConnection: true }),
      candidate({ connectionId: 'aws', name: 'aws-s3', provider: 'aws' }),
      candidate({ connectionId: 'wasabi', name: 'wasabi-s3', provider: 'wasabi' }),
    ]))
    renderPanel()

    await userEvent.click(await screen.findByRole('button', { name: 'Wasabi' }))
    expect(screen.getByRole('button', { name: 'Wasabi' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText('wasabi-s3')).toBeInTheDocument()
    expect(screen.getByText('onprem-s3')).toBeInTheDocument()
    expect(screen.queryByText('aws-s3')).toBeNull()
  })

  it('行を開くと費用の内訳が出る', async () => {
    vi.mocked(api.estimate).mockResolvedValue(estimate([
      candidate({
        upfront: { egress: 3890, retrieval: 0, getRequests: 0.05, putRequests: 4.53, total: 3894.58 },
        monthlyUsd: 1043,
      }),
    ]))
    renderPanel()

    await userEvent.click(await screen.findByRole('button', { expanded: false }))
    expect(screen.getByText('移動元から出す (egress)')).toBeInTheDocument()
    expect(screen.getByText('$3,890')).toBeInTheDocument()
    // PUT はリクエスト数も添える (マルチパートで実数が効くため)。
    expect(screen.getByText('100,000 回')).toBeInTheDocument()
  })

  it('注意は件数を出し、開くと全文が読める', async () => {
    vi.mocked(api.estimate).mockResolvedValue(estimate([
      candidate({
        warnings: [
          { code: 'smallObjects', averageObjectBytes: 1024, minimumBillableBytes: 128 * 1024 },
          { code: 'sourceArchiveRestore' },
        ],
      }),
    ]))
    renderPanel()

    expect(await screen.findByLabelText('注意 2 件')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { expanded: false }))
    expect(screen.getByText('平均 1.0 KiB は最小課金サイズ 128.0 KiB を下回ります。小さいオブジェクトもこのサイズとして課金されます。')).toBeInTheDocument()
    expect(screen.getByText(/移動元がアーカイブクラスです。/)).toBeInTheDocument()
  })

  // どの候補にも付く説明で注意の印に見慣れると、容量不足を見落とすため。
  it('移動先のクラスならいつも出る説明は、注意の件数に数えずに開いた中で分けて出す', async () => {
    vi.mocked(api.estimate).mockResolvedValue(estimate([
      candidate({ warnings: [{ code: 'minDuration', days: 180 }, { code: 'archiveRetrievalTime' }] }),
    ]))
    renderPanel()

    await screen.findByText('archive-s3')
    expect(screen.queryByLabelText(/^注意/)).toBeNull()
    await userEvent.click(screen.getByRole('button', { expanded: false }))
    expect(screen.getByText('この移動先について')).toBeInTheDocument()
    expect(screen.getByText('最小保存期間 180 日。180 日以内に削除しても 180 日分は課金されます。')).toBeInTheDocument()
    expect(screen.getByText('取り出しは即時ではありません。要求してから数分〜十数時間かかります。')).toBeInTheDocument()
  })

  it('容量不足は行に赤い札を出し、開いた中では費用より先に出す', async () => {
    vi.mocked(api.estimate).mockResolvedValue(estimate([
      candidate({
        warnings: [
          { code: 'wasabiPolicy' },
          { code: 'capacity', capacityBytes: 20 * 1024 * 1024, requiredBytes: 84 * 1024 * 1024 },
        ],
      }),
    ]))
    const { container } = renderPanel()

    expect(await screen.findByText('容量不足')).toHaveClass('status-danger')
    await userEvent.click(screen.getByRole('button', { expanded: false }))
    const detail = container.querySelector('.est-detail td')!
    expect(detail.firstElementChild).toHaveTextContent('移動先の容量 20.0 MiB を超えます')
  })

  it('取得済みならその日時を脚注に出す', async () => {
    vi.mocked(api.estimate).mockResolvedValue(estimate([candidate()]))
    renderPanel()
    expect(await screen.findByText(/に取得/)).toBeInTheDocument()
  })

  it('まだ取得していなければ同梱だと伝える', async () => {
    // 費用 0 が「無料」なのか「単価を引けていない」のかを取り違えさせない。
    vi.mocked(api.estimate).mockResolvedValue(estimate([candidate()], {
      catalog: {
        asOf: '2026-08-22', awsPublishedAt: null,
        source: 'bundled', fetchedAt: null, stale: true, manualFacts: MANUAL_FACTS,
      },
    }))
    renderPanel()
    expect(await screen.findByText(/同梱の 2026-08-22 版（まだ取得していません）/))
      .toBeInTheDocument()
  })

  it('単価が古ければ更新を促す', async () => {
    vi.mocked(api.estimate).mockResolvedValue(estimate([candidate()], {
      catalog: {
        asOf: '2025-01-01', awsPublishedAt: null,
        source: 'fetched', fetchedAt: '2025-01-01T00:00:00Z', stale: true,
        manualFacts: MANUAL_FACTS,
      },
    }))
    renderPanel()
    expect(await screen.findByText(/単価が古くなっています/)).toBeInTheDocument()
  })

  it('単価の更新の権限が無い人には「単価を更新」を出さず、単価が古いという表示だけを出す', async () => {
    vi.mocked(api.estimate).mockResolvedValue(estimate([candidate()], {
      catalog: {
        asOf: '2026-08-22', awsPublishedAt: null,
        source: 'bundled', fetchedAt: null, stale: true, manualFacts: MANUAL_FACTS,
      },
    }))
    renderPanel({ role: 'curator' })
    expect(await screen.findByText('単価が古くなっています。')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '単価を更新' })).toBeNull()
  })

  it('単価を更新すると、完了後に見積もりを取り直す', async () => {
    vi.mocked(api.estimate).mockResolvedValue(estimate([candidate()]))
    vi.mocked(api.refreshPricing).mockResolvedValue({ jobId: 7 })
    vi.mocked(api.getJob).mockResolvedValue({ id: 7, status: 'done', result: null })

    renderPanel()
    fireEvent.click(await screen.findByRole('button', { name: '単価を更新' }))

    await waitFor(() => expect(api.refreshPricing).toHaveBeenCalled())
    // 新しい単価で数字が変わるのを見せたいので、完了を待って取り直す。
    await waitFor(() => expect(api.estimate).toHaveBeenCalledTimes(2), { timeout: 3000 })
  })

  it('単価の更新に失敗したら理由を出す (見積もりは残る)', async () => {
    vi.mocked(api.estimate).mockResolvedValue(estimate([candidate()]))
    vi.mocked(api.refreshPricing).mockResolvedValue({ jobId: 7 })
    vi.mocked(api.getJob).mockResolvedValue({
      id: 7, status: 'error', result: null, error: 'getaddrinfo ENOTFOUND',
    })

    renderPanel()
    fireEvent.click(await screen.findByRole('button', { name: '単価を更新' }))

    // 外に出られない環境ではここに来る。同梱の単価で表は出たまま。
    expect(await screen.findByText(/ENOTFOUND/, {}, { timeout: 3000 })).toBeInTheDocument()
    expect(screen.getByText('archive-s3')).toBeInTheDocument()
  })

  it('単価の更新に失敗しても、単価が古いという表示は残す', async () => {
    vi.mocked(api.estimate).mockResolvedValue(estimate([candidate()], {
      catalog: {
        asOf: '2026-08-22', awsPublishedAt: null,
        source: 'bundled', fetchedAt: null, stale: true, manualFacts: MANUAL_FACTS,
      },
    }))
    vi.mocked(api.refreshPricing).mockResolvedValue({ jobId: 7 })
    vi.mocked(api.getJob).mockResolvedValue({
      id: 7, status: 'error', result: null,
      error: 'could not connect to calculator.aws (getaddrinfo EAI_AGAIN calculator.aws); estimates keep using the bundled prices as of 2026-08-22',
    })

    renderPanel()
    fireEvent.click(await screen.findByRole('button', { name: '単価を更新' }))

    expect(await screen.findByText(/could not connect to calculator\.aws/, {}, { timeout: 3000 })).toBeInTheDocument()
    expect(screen.getByText('単価が古くなっています。')).toBeInTheDocument()
  })

  it('StrictMode でも、単価の更新が終わるまで待って結果を出す', async () => {
    vi.mocked(api.estimate).mockResolvedValue(estimate([candidate()]))
    vi.mocked(api.refreshPricing).mockResolvedValue({ jobId: 7 })
    vi.mocked(api.getJob).mockResolvedValue({ id: 7, status: 'error', result: null, error: 'pricing failed' })
    render(
      <StrictMode>
        <SignedInAs role="operator"><EstimatePanel connectionId="src" bucket="b" prefix="d/" scanStart={{ start: vi.fn() }} /></SignedInAs>
      </StrictMode>,
    )
    fireEvent.click(await screen.findByRole('button', { name: '単価を更新' }))
    expect(await screen.findByText('pricing failed', {}, { timeout: 3000 })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '単価を更新' })).toBeEnabled()
  })

  it('平均オブジェクトサイズを出す (所要時間の律速が読めるように)', async () => {
    vi.mocked(api.estimate).mockResolvedValue(estimate([candidate()]))
    renderPanel()
    expect(await screen.findByText(/平均 304\.5 MiB/)).toBeInTheDocument()
  })

  it('料金 API から取れない値の出所を畳んで出す', async () => {
    vi.mocked(api.estimate).mockResolvedValue(estimate([candidate()]))
    renderPanel()
    // 「取得日が新しい = 全部新しい」と読み違えさせないための注記。
    expect(await screen.findByText(/料金 API から取れないため手入力です（2026-08-22 確認）/))
      .toBeInTheDocument()
    expect(screen.getByText(/^AWS の最小保存期間 \(Standard-IA/)).toBeInTheDocument()
    // 同じドメインの別ページを区別できるよう、パスまで出す。
    expect(screen.getByRole('link', { name: 'wasabi.com/pricing/faq' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'aws.amazon.com/s3/pricing' })).toBeInTheDocument()
  })

  it('失敗したらエラーを出す', async () => {
    vi.mocked(api.estimate).mockRejectedValue(new Error('boom'))
    renderPanel()
    expect(await screen.findByText('boom')).toBeInTheDocument()
  })

  it('読み込み中を出す', async () => {
    vi.mocked(api.estimate).mockReturnValue(new Promise(() => {}))
    renderPanel()
    await waitFor(() => expect(screen.getByText('見積もり中…')).toBeInTheDocument())
  })
})
