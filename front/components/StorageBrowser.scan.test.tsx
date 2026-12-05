import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { StorageBrowser } from './StorageBrowser'
import { ConnectionContext } from '../lib/connectionContext'
import { connectionFixture } from '../tests/connectionFixture'
import { SignedInAs } from '../tests/SignedInAs'
import type { BuiltInRole } from '../tests/authAsRole'

vi.mock('../lib/api/client', () => ({
  api: {
    list: vi.fn(),
    invalidateList: vi.fn(),
    downloadUrl: vi.fn(() => 'http://x/dl'),
    tags: vi.fn(() => Promise.resolve([])),
    tagAssignments: vi.fn(() => Promise.resolve({})),
    settings: vi.fn(() => Promise.resolve({})),
    listConnections: vi.fn(() => Promise.resolve([])),
    lastFetched: { list: vi.fn(() => null) },
    latestScan: vi.fn(),
    startScan: vi.fn(),
    getJob: vi.fn(),
    cancelJob: vi.fn(() => Promise.resolve()),
    estimate: vi.fn(() => Promise.resolve(null)),
  },
}))

import { api } from '../lib/api/client'
import { latestScanJobs } from '../tests/latestScanJobs'

const mock = (fn: unknown): ReturnType<typeof vi.fn> => fn as ReturnType<typeof vi.fn>

const RESULT = {
  objectCount: 1234, totalBytes: 5_000_000_000,
  children: [], extensions: [], partial: false,
}
const RESCANNED = { ...RESULT, objectCount: 2000 }

beforeEach(() => {
  mock(api.list).mockResolvedValue({ directories: [], files: [{ key: 'p/a.wav', size: 1, lastModified: null }], nextCursor: null })
})

afterEach(() => {
  mock(api.list).mockReset()
  vi.clearAllMocks()
})

// 走査を始める・中止するには jobs:operate が要る。組み込みのロールでは operator と admin が持つ。
function renderBrowser({ scanEnabled = true, role = 'operator' }: { scanEnabled?: boolean; role?: BuiltInRole } = {}) {
  return render(
    <MemoryRouter>
      <SignedInAs role={role}>
        <ConnectionContext.Provider value={{ ...connectionFixture('c1'), scanEnabled }}>
          <StorageBrowser connectionId="c1" bucket="b1" prefix="p/" />
        </ConnectionContext.Provider>
      </SignedInAs>
    </MemoryRouter>,
  )
}

/** 帯の右端 (配下の集計の要約)。 */
function band(container: HTMLElement): HTMLElement {
  return container.querySelector<HTMLElement>('.cache-banner-trailing')!
}

describe('一覧の帯の配下の集計', () => {
  it('走査済みなら、件数と一緒に走査した日時を出す', async () => {
    mock(api.latestScan).mockResolvedValue(latestScanJobs({ latestDone: { id: 1, status: 'done', result: RESULT, finishedAt: '2026-08-18T07:00:00.000Z' } }))
    const { container } = renderBrowser()
    const time = await within(await waitFor(() => band(container))).findByText(/に走査/)
    expect(time.tagName).toBe('TIME')
    expect(time).toHaveAttribute('dateTime', '2026-08-18T07:00:00.000Z')
    expect(band(container)).toHaveTextContent('1,234')
  })

  it('ダイアログで走査を始めて閉じても、帯を走査中にし、終わったら帯の数字を差し替える', async () => {
    mock(api.latestScan).mockResolvedValue(latestScanJobs({ latestDone: { id: 1, status: 'done', result: RESULT, finishedAt: '2026-08-18T07:00:00.000Z' } }))
    mock(api.startScan).mockResolvedValue({ jobId: 9 })
    mock(api.getJob)
      .mockResolvedValueOnce({ id: 9, status: 'running', progress: { kind: 'count', done: 500 } })
      .mockResolvedValue({ id: 9, status: 'done', result: RESCANNED, finishedAt: '2026-08-19T07:00:00.000Z' })
    const user = userEvent.setup()
    const { container } = renderBrowser()

    await user.click(await screen.findByRole('button', { name: '内訳' }))
    await user.click(await screen.findByRole('button', { name: '再走査' }))
    await user.click(screen.getByRole('button', { name: '閉じる' }))

    expect(await within(band(container)).findByRole('button', { name: /配下を走査中… 500件/ })).toBeInTheDocument()
    await waitFor(() => expect(band(container)).toHaveTextContent('2,000'), { timeout: 3000 })
    expect(band(container)).not.toHaveTextContent('走査中')
  })

  it('一覧を開いた時点で走査中なら、帯を走査中にする', async () => {
    mock(api.latestScan).mockResolvedValue(latestScanJobs({ active: { id: 42, status: 'running', progress: { kind: 'count', done: 88000 }, result: null } }))
    mock(api.getJob).mockResolvedValue({ id: 42, status: 'running', progress: { kind: 'count', done: 92000 }, result: null })
    const { container } = renderBrowser()
    expect(await within(await waitFor(() => band(container))).findByRole('button', { name: /配下を走査中… 92,000件/ })).toBeInTheDocument()
  })

  it('初めての走査が失敗したら、帯に失敗を出し、押すと理由の出るダイアログを開く', async () => {
    mock(api.latestScan).mockResolvedValue(latestScanJobs({}))
    mock(api.startScan).mockResolvedValue({ jobId: 9 })
    mock(api.getJob).mockResolvedValue({ id: 9, status: 'error', result: null, error: 'the scan stopped before counting any object' })
    const user = userEvent.setup()
    const { container } = renderBrowser()

    await user.click(await screen.findByRole('button', { name: '配下を集計する' }))
    await user.click(await screen.findByRole('button', { name: '走査する' }))
    expect(await screen.findByText('the scan stopped before counting any object')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '閉じる' }))

    await user.click(within(band(container)).getByRole('button', { name: '配下の走査に失敗しました' }))
    expect(await screen.findByText('the scan stopped before counting any object')).toBeInTheDocument()
  })

  it('再走査が失敗したら、帯は前回の結果に戻り、再走査に失敗したと添える', async () => {
    mock(api.latestScan).mockResolvedValue(latestScanJobs({ latestDone: { id: 1, status: 'done', result: RESULT, finishedAt: '2026-08-18T07:00:00.000Z' } }))
    mock(api.startScan).mockResolvedValue({ jobId: 9 })
    mock(api.getJob).mockResolvedValue({ id: 9, status: 'error', result: null, error: 'storage service error' })
    const user = userEvent.setup()
    const { container } = renderBrowser()

    await user.click(await screen.findByRole('button', { name: '内訳' }))
    await user.click(await screen.findByRole('button', { name: '再走査' }))
    expect(await screen.findByText('storage service error')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '閉じる' }))

    expect(band(container)).toHaveTextContent('1,234')
    expect(band(container)).toHaveTextContent('再走査に失敗')
    expect(band(container)).not.toHaveTextContent('走査中')
  })

  it('検索欄に打っても、走査の対象は開いているディレクトリのまま', async () => {
    mock(api.latestScan).mockResolvedValue(latestScanJobs({ latestDone: { id: 1, status: 'done', result: RESULT, finishedAt: null } }))
    const user = userEvent.setup()
    const { container } = renderBrowser()
    await waitFor(() => expect(band(container)).toHaveTextContent('1,234'))

    await user.type(screen.getByRole('searchbox'), 'a')
    await waitFor(() => expect(api.list).toHaveBeenLastCalledWith(expect.objectContaining({ prefix: 'p/a' })))
    expect(api.latestScan).toHaveBeenCalledTimes(1)
    expect(api.latestScan).toHaveBeenCalledWith('c1', 'b1', 'p/')
    expect(band(container)).toHaveTextContent('1,234')
  })
})

describe('走査を許可しない接続', () => {
  it('未走査なら、帯に「配下を集計する」を出さない', async () => {
    mock(api.latestScan).mockResolvedValue(latestScanJobs({}))
    const { container } = renderBrowser({ scanEnabled: false })
    await screen.findByText('a.wav')
    await waitFor(() => expect(api.latestScan).toHaveBeenCalled())
    expect(screen.queryByRole('button', { name: '配下を集計する' })).toBeNull()
    expect(band(container)).toBeEmptyDOMElement()
  })

  it('走査済みの結果は読めるが、ダイアログに走査の操作を出さず、理由を書く', async () => {
    mock(api.latestScan).mockResolvedValue(latestScanJobs({ latestDone: { id: 1, status: 'done', result: RESULT, finishedAt: null } }))
    const user = userEvent.setup()
    renderBrowser({ scanEnabled: false })
    await user.click(await screen.findByRole('button', { name: '内訳' }))
    expect(await screen.findByText('この接続は配下の走査を許可していません。')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '再走査' })).toBeNull()

    await user.click(screen.getByRole('tab', { name: '移送の見積もり' }))
    await screen.findByText(/見積もりには配下の集計が要ります/)
    expect(screen.queryByRole('button', { name: '走査する' })).toBeNull()
  })
})

describe('走査の権限 (jobs:operate) が無い人', () => {
  it('未走査なら、帯に「配下を集計する」を出さない', async () => {
    mock(api.latestScan).mockResolvedValue(latestScanJobs({}))
    const { container } = renderBrowser({ role: 'viewer' })
    await screen.findByText('a.wav')
    await waitFor(() => expect(api.latestScan).toHaveBeenCalled())
    expect(band(container)).toBeEmptyDOMElement()
  })

  it('走査済みの結果は読めるが、走査の操作の代わりに要る権限を書く', async () => {
    mock(api.latestScan).mockResolvedValue(latestScanJobs({ latestDone: { id: 1, status: 'done', result: RESULT, finishedAt: null } }))
    const user = userEvent.setup()
    renderBrowser({ role: 'curator' })
    await user.click(await screen.findByRole('button', { name: '内訳' }))
    expect(await screen.findByText('配下の走査には「Jobs: 実行・停止」の権限が必要です。')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '再走査' })).toBeNull()
  })
})
