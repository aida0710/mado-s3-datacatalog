import { CONNECTION_SETTINGS_FIXTURE, PRICING_FIXTURE } from '../lib/api/fixtures'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { api } from '../lib/api/client'
import { AUTH_FIXTURE } from '../lib/auth-fixture'
import { AuthContext } from '../lib/auth-context'
import { ConnectionContext } from '../lib/connectionContext'
import type { CapacityOverview, CapacityScanJob, Connection } from '../lib/api/types'
import { ALL_CAPABILITIES_ON } from '../lib/api/types'
import CapacityMetricsPage from './CapacityMetricsPage'

const connection: Connection = {
  id: 'c1', name: 'test', endpoint: 'https://example.com', region: 'auto',
  accessKeyIdMasked: '***', forcePathStyle: true, listObjectsVersion: 'v2',
  capabilities: ALL_CAPABILITIES_ON, ...CONNECTION_SETTINGS_FIXTURE, scanEnabled: true, listCacheTtlSec: 86400,
  capacityTracking: { enabled: true, intervalSeconds: 86400 },
  pricing: PRICING_FIXTURE, isDefault: false, visibility: { mode: 'public', allowedUsers: [] },
  createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z',
}

const point = (totalBytes: number, objectCount: number, collectedAt: string) => ({
  totalBytes, objectCount, collectedAt,
})

afterEach(() => vi.restoreAllMocks())

interface MountOptions {
  /** null なら AuthContext を置かない (権限の無い利用者)。 */
  permissions?: string[] | null
  scanJobs?: CapacityScanJob[]
  initialEntry?: string
  /** 一覧の応答の上書き。 */
  overview?: Partial<CapacityOverview>
  /** 接続の設定の上書き。 */
  connectionSettings?: Partial<Connection>
}

function mount({ permissions = null, scanJobs = [], initialEntry = '/?view=capacity', overview = {}, connectionSettings = {} }: MountOptions = {}) {
  vi.spyOn(api, 'capacityOverview').mockResolvedValue({
    connectionId: 'c1', days: 90, capacityBytes: null, bucketListError: null,
    tracking: {
      enabled: true, intervalSeconds: 86400, nextRunAt: '2026-09-11T00:00:00Z',
      lastAttemptAt: null, lastStatus: 'waiting', lastError: null, consecutiveFailures: 0,
    },
    scan: { jobs: scanJobs },
    buckets: [
      {
        bucket: 'archive', lastSuccessAt: '2026-09-10T00:00:00Z', lastStatus: 'success', lastError: null,
        points: [point(1000, 10, '2026-09-09T00:00:00Z'), point(1500, 12, '2026-09-10T00:00:00Z')],
        prefixes: [{ prefix: 'ja/', totalBytes: 1200, objectCount: 9, previous: { totalBytes: 800, objectCount: 7 } }],
      },
      {
        bucket: 'example-bucket', lastSuccessAt: '2026-09-10T00:00:00Z', lastStatus: 'success', lastError: null,
        points: [point(2500, 20, '2026-09-10T00:00:00Z')],
        prefixes: [],
      },
      {
        bucket: 'unmeasured', lastSuccessAt: null, lastStatus: 'waiting', lastError: null,
        points: [],
        prefixes: [],
      },
    ],
    ...overview,
  })
  const content = (
    <MemoryRouter initialEntries={[initialEntry]}>
      <ConnectionContext.Provider value={{ ...connection, ...connectionSettings }}>
        <CapacityMetricsPage connectionId="c1" />
      </ConnectionContext.Provider>
    </MemoryRouter>
  )
  if (permissions === null) return render(content)
  return render(
    <AuthContext.Provider value={{
      user: {
        id: 'u1', username: 'user', email: null, displayName: 'User', signatureName: 'User',
        roles: ['viewer'], permissions, mustChangePassword: false, authMethods: ['local'],
      },
      logout: vi.fn(), reload: vi.fn(),
    }}>
      {content}
    </AuthContext.Provider>,
  )
}

describe('CapacityMetricsPage', () => {
  it('全bucketを同時表示し、connection全体の合計を出す', async () => {
    mount()
    expect(await screen.findByRole('heading', { name: 'archive' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'example-bucket' })).toBeInTheDocument()
    expect(screen.getByText('3.9 KiB')).toBeInTheDocument()
    expect(screen.getByText('32')).toBeInTheDocument()
    expect(screen.getByText('2 / 3バケット')).toBeInTheDocument()
    expect(screen.queryByRole('combobox', { name: 'バケット' })).not.toBeInTheDocument()
    expect(screen.getAllByRole('heading', { level: 3 }).map(element => element.textContent)).toEqual(['example-bucket', 'archive', 'unmeasured'])
  })

  it('計測済みbucketのカードに直下のディレクトリ別の内訳を出す', async () => {
    mount()
    const breakdown = await screen.findByRole('region', { name: 'archiveの直下のディレクトリ別の容量' })
    expect(breakdown).toHaveTextContent('ja/')
    expect(breakdown).toHaveTextContent('+400 B (+50.0%)')
    expect(screen.getByText(/直下にディレクトリはありません/)).toBeInTheDocument()
  })

  it('connection編集権限がある場合だけ全bucket強制計測を表示する', async () => {
    const start = vi.spyOn(api, 'startCapacityScan').mockResolvedValue({
      jobs: [{ bucket: 'archive', jobId: 9 }, { bucket: 'example-bucket', jobId: 10 }],
    })
    const user = userEvent.setup()
    mount({ permissions: ['storage:read', 'connections:manage'] })
    await user.click(await screen.findByRole('button', { name: '今すぐ全バケットを計測' }))
    expect(screen.getByRole('link', { name: '接続設定' })).toBeInTheDocument()
    await waitFor(() => expect(start).toHaveBeenCalledWith('c1'))
  })

  it('今すぐ計測で始めた計測が終わったら、開始のお知らせを「計測が終わりました」に替える', async () => {
    const running: CapacityScanJob = {
      jobId: 9, bucket: 'archive', status: 'running', objectCount: 10,
      createdAt: '2026-09-10T00:00:00Z', startedAt: new Date().toISOString(),
    }
    vi.spyOn(api, 'startCapacityScan').mockResolvedValue({ jobs: [{ bucket: 'archive', jobId: 9 }, { bucket: 'example-bucket', jobId: 10 }] })
    const user = userEvent.setup()
    mount({ permissions: ['storage:read', 'connections:manage'] })
    const overview = vi.mocked(api.capacityOverview)
    const finished = await overview.mock.results[0]!.value as CapacityOverview
    overview.mockResolvedValueOnce({ ...finished, scan: { jobs: [running] } })

    await user.click(await screen.findByRole('button', { name: '今すぐ全バケットを計測' }))
    expect(await screen.findByText('2バケットの計測を開始しました。完了すると順次反映されます。')).toBeInTheDocument()
    expect(await screen.findByText('計測が終わりました。', {}, { timeout: 3000 })).toBeInTheDocument()
    expect(screen.queryByText(/計測を開始しました/)).toBeNull()
  })

  it('走査中のbucket・経過時間・object数を表示して再実行を無効にする', async () => {
    mount({ permissions: ['storage:read', 'connections:manage'], scanJobs: [{
      jobId: 9, bucket: 'archive', status: 'running', objectCount: 123_456,
      createdAt: '2026-09-10T00:00:00Z', startedAt: new Date().toISOString(),
    }, {
      jobId: 10, bucket: 'example-bucket', status: 'queued', objectCount: 0,
      createdAt: '2026-09-10T00:00:00Z', startedAt: null,
    }] })

    expect(await screen.findByText('archiveを走査中…')).toBeInTheDocument()
    expect(screen.getByText(/現在1分目 · 123,456オブジェクト目 · 残り1バケット/)).toBeInTheDocument()
    expect(screen.getByText('走査中 · 123,456件')).toBeInTheDocument()
    expect(screen.getByText('計測待ち')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '計測中…' })).toBeDisabled()
  })

  // 鍵を直す間も、計測済みの値と定期計測の状態 (回数・次回) を見られるようにする (capacity-13)。
  it('ストレージから一覧を取れなくても、計測済みの値と定期計測の状態を出し、理由を添えて、今すぐ計測は押せなくする', async () => {
    mount({
      permissions: ['capacity:operate', 'connections:manage'],
      overview: {
        bucketListError: "the storage does not recognize this connection's access key ID (InvalidAccessKeyId)",
        tracking: {
          enabled: true, intervalSeconds: 21600, nextRunAt: '2026-09-11T00:00:00Z',
          lastAttemptAt: '2026-09-10T18:00:00Z', lastStatus: 'error', lastError: 'could not list buckets', consecutiveFailures: 3,
        },
      },
    })
    const failure = (await screen.findByText('ストレージからバケットの一覧を取得できませんでした。表示しているのは計測済みの値です。')).closest('.notice')!
    expect(failure).toHaveClass('error')
    expect(failure).toHaveTextContent('InvalidAccessKeyId')
    expect(screen.getByText('定期計測が3回続けて失敗しています。')).toBeInTheDocument()
    expect(screen.getByText(/^6時間ごとに全バケットを計測 · 次回/)).toBeInTheDocument()
    expect(screen.getByText('3.9 KiB')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'archive' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '接続設定' })).toHaveAttribute('href', '/settings/connections/c1')
    expect(screen.getByRole('button', { name: '今すぐ全バケットを計測' })).toBeDisabled()
  })

  it('一覧を取れず計測の対象も無ければ、「バケットがありません」とは書かない', async () => {
    mount({ overview: { bucketListError: 'could not connect to the endpoint (ECONNREFUSED)', buckets: [] } })
    expect(await screen.findByText('could not connect to the endpoint (ECONNREFUSED)')).toBeInTheDocument()
    expect(screen.queryByText('バケットが見つかりません')).toBeNull()
  })

  // 出している値が無いのに「計測済みの値です」と書くと、どこかに値があるように読める。
  it('一覧を取れず計測済みの値も無ければ、計測済みの値を出しているとは書かない', async () => {
    mount({
      overview: {
        bucketListError: 'could not connect to the endpoint (ECONNREFUSED)',
        buckets: [{ bucket: 'unmeasured', lastSuccessAt: null, lastStatus: 'waiting', lastError: null, points: [], prefixes: [] }],
      },
    })
    const failure = (await screen.findByText('ストレージからバケットの一覧を取得できませんでした。')).closest('.notice')!
    expect(failure).toHaveTextContent('ECONNREFUSED')
    expect(screen.queryByText(/表示しているのは計測済みの値です/)).toBeNull()
  })

  it('容量メトリクスを引けなければ、API の文と接続設定へのリンクを出し、今すぐ計測は押せなくする', async () => {
    vi.spyOn(api, 'capacityOverview').mockRejectedValue(new Error('storage service error'))
    render(
      <MemoryRouter initialEntries={['/?view=capacity']}>
        <AuthContext.Provider value={AUTH_FIXTURE}><ConnectionContext.Provider value={connection}>
          <CapacityMetricsPage connectionId="c1" />
        </ConnectionContext.Provider></AuthContext.Provider>
      </MemoryRouter>,
    )
    expect(await screen.findByText('storage service error')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '接続設定' })).toHaveAttribute('href', '/settings/connections/c1')
    expect(screen.getByRole('button', { name: '今すぐ全バケットを計測' })).toBeDisabled()
  })

  it('定期計測が有効なら、周期に次回と前回の計測の時刻を添える', async () => {
    mount({ overview: { tracking: {
      enabled: true, intervalSeconds: 21600, nextRunAt: '2026-09-11T00:00:00Z',
      lastAttemptAt: '2026-09-10T18:00:00Z', lastStatus: 'waiting', lastError: null, consecutiveFailures: 0,
    } } })
    expect(await screen.findByText(/^6時間ごとに全バケットを計測 · 次回 2026-09-1\d \d\d:00 · 前回 2026-09-1\d \d\d:00/)).toBeInTheDocument()
  })

  it('定期計測が失敗し続けていれば、回数と API の理由を出す', async () => {
    mount({ overview: { tracking: {
      enabled: true, intervalSeconds: 21600, nextRunAt: '2026-09-11T00:00:00Z',
      lastAttemptAt: '2026-09-10T18:00:00Z', lastStatus: 'error', lastError: 'could not list buckets', consecutiveFailures: 3,
    } } })
    const failure = (await screen.findByText('定期計測が3回続けて失敗しています。')).closest('.notice')!
    expect(failure).toHaveClass('error')
    expect(failure).toHaveTextContent('could not list buckets')
  })

  it('接続に容量の上限があれば、合計に上限と使用率を添え、超えたら警告の色にする', async () => {
    mount({ overview: { capacityBytes: 2048 } })
    const total = (await screen.findByText('/ 上限 2.0 KiB（195%）')).closest('dd')!
    expect(total).toHaveTextContent('3.9 KiB')
    expect(total).toHaveClass('capacity-over-limit')
  })

  it('URL で指されたバケットのカードへ移って枠で示し、期間を替えても残す', async () => {
    // jsdom には scrollIntoView が無いので、このテストの間だけ置く。
    const scrollIntoView = vi.fn()
    Element.prototype.scrollIntoView = scrollIntoView
    onTestFinished(() => { Reflect.deleteProperty(Element.prototype, 'scrollIntoView') })
    const user = userEvent.setup()
    mount({ initialEntry: '/?view=capacity&bucket=unmeasured' })
    const card = (await screen.findByRole('heading', { name: 'unmeasured' })).closest('article')!
    expect(card).toHaveClass('focused')
    expect(scrollIntoView.mock.contexts).toEqual([card])

    await user.click(screen.getByRole('button', { name: '7日' }))
    expect(screen.getByRole('heading', { name: 'unmeasured' }).closest('article')).toHaveClass('focused')
  })

  it('ずっと空のバケットは、グラフと直下の内訳の代わりに空だと書く', async () => {
    mount({ overview: { buckets: [{
      bucket: 'empty-bucket', lastSuccessAt: '2026-09-10T00:00:00Z', lastStatus: 'success', lastError: null,
      points: [point(0, 0, '2026-09-09T00:00:00Z'), point(0, 0, '2026-09-10T00:00:00Z')],
      prefixes: [],
    }] } })
    expect(await screen.findByText('空のバケットです。')).toBeInTheDocument()
    expect(screen.queryByRole('img', { name: /容量推移グラフ/ })).toBeNull()
    expect(screen.queryByText(/直下にディレクトリはありません/)).toBeNull()
  })

  it('閲覧userには設定導線と強制計測を表示しない', async () => {
    mount({ permissions: ['storage:read'] })
    await screen.findByRole('heading', { name: 'archive' })
    expect(screen.queryByRole('button', { name: '今すぐ全バケットを計測' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: '接続設定' })).not.toBeInTheDocument()
  })

  it('メトリクス集計が無効なconnectionでは強制計測を無効にする', async () => {
    const restricted = { ...connection, capacityMetricsEnabled: false }
    vi.spyOn(api, 'capacityOverview').mockResolvedValue({
      connectionId: 'c1', days: 90, capacityBytes: null, bucketListError: null,
      tracking: {
        enabled: false, intervalSeconds: 86400, nextRunAt: null,
        lastAttemptAt: null, lastStatus: 'paused', lastError: null, consecutiveFailures: 0,
      },
      scan: { jobs: [] },
      buckets: [],
    })
    render(
      <MemoryRouter initialEntries={['/?view=capacity']}>
        <AuthContext.Provider value={AUTH_FIXTURE}><ConnectionContext.Provider value={restricted}>
          <CapacityMetricsPage connectionId="c1" />
        </ConnectionContext.Provider></AuthContext.Provider>
      </MemoryRouter>,
    )
    expect(await screen.findByRole('button', { name: '今すぐ全バケットを計測' })).toBeDisabled()
  })
})

describe('CapacityMetricsPage - 計測を許可しない接続', () => {
  it('配下の走査を許可しないと、理由と接続設定へのリンクを出し、カードの「2回計測すると…」も理由に替える', async () => {
    mount({ permissions: ['connections:manage'], connectionSettings: { scanEnabled: false } })
    await screen.findByRole('heading', { name: 'archive' })
    const reason = 'この接続は配下の走査を許可していません。'
    expect(screen.getByText(reason, { selector: '.notice > span' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '接続設定を開く' })).toHaveAttribute('href', '/settings/connections/c1')
    expect(screen.getByRole('button', { name: '今すぐ全バケットを計測' })).toHaveAttribute('title', reason)
    expect(screen.getAllByText(reason, { selector: '.capacity-chart-empty' })).toHaveLength(2)
    expect(screen.queryByText('2回計測するとグラフを表示します')).toBeNull()
  })

  it('メトリクス集計を許可しないと、その理由を出す', async () => {
    mount({ permissions: ['connections:manage'], connectionSettings: { capacityMetricsEnabled: false } })
    await screen.findByRole('heading', { name: 'archive' })
    expect(screen.getByText('この接続はバケットのメトリクス集計を許可していません。', { selector: '.notice > span' })).toBeInTheDocument()
  })

  it('接続を管理できないユーザーには、理由だけを出し、接続設定へは案内しない', async () => {
    mount({ permissions: ['storage:read'], connectionSettings: { scanEnabled: false } })
    await screen.findByRole('heading', { name: 'archive' })
    expect(screen.getByText('この接続は配下の走査を許可していません。', { selector: '.notice > span' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: '接続設定を開く' })).toBeNull()
  })
})
