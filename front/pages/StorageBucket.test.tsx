import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '@mado/design-system/http'
import StorageBucket from './StorageBucket'
import { AuthContext } from '../lib/auth-context'
import { AUTH_FIXTURE } from '../lib/auth-fixture'
import { ConnectionContext } from '../lib/connectionContext'
import { connectionFixture } from '../tests/connectionFixture'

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
    latestScan: vi.fn(() => Promise.resolve({ active: null, latestDone: null, latestFailure: null })),
  },
}))
// 見出し・README・プレビューはこのテストの対象外。見出しは補足 (容量メトリクスへの導線) だけを描く。
vi.mock('../components/Breadcrumb', () => ({
  Breadcrumb: ({ description }: { description?: ReactNode }) => <header>{description}</header>,
}))
// README は、一覧から渡された「この場所が空か」だけを見せる。
vi.mock('../components/ReadmeView', () => ({
  ReadmeView: ({ directoryIsEmpty }: { directoryIsEmpty?: boolean }) => (
    <section aria-label="README">{`空か: ${String(directoryIsEmpty)}`}</section>
  ),
}))
vi.mock('../components/PreviewDrawer', () => ({ PreviewDrawer: () => null }))

import { api } from '../lib/api/client'

const listMock = api.list as ReturnType<typeof vi.fn>

afterEach(() => {
  listMock.mockReset()
  vi.clearAllMocks()
})

function renderBucket(path: string, { canManageConnections = true, connection = connectionFixture('c1') } = {}) {
  const auth = canManageConnections ? AUTH_FIXTURE : { ...AUTH_FIXTURE, user: { ...AUTH_FIXTURE.user!, permissions: [] } }
  return render(
    <AuthContext.Provider value={auth}>
      <MemoryRouter initialEntries={[path]}>
        {/* 見出しを差し替えているので、場所を移る導線をテストの側に置く。 */}
        <nav><Link to="/storage/c1/gone/">gone へ</Link><Link to="/storage/c1/b2/">b2 へ</Link></nav>
        <Routes>
          <Route
            path="/storage/c1/:bucket/*"
            element={<ConnectionContext.Provider value={connection}><StorageBucket connectionId="c1" /></ConnectionContext.Provider>}
          />
        </Routes>
      </MemoryRouter>
    </AuthContext.Provider>,
  )
}

describe('StorageBucket - 場所を移ったとき', () => {
  it('サブディレクトリへ移ると、検索語と再帰検索を消して移動先を全部並べる', async () => {
    listMock.mockImplementation(async ({ prefix }: { prefix: string }) => (
      prefix.startsWith('voice/jp/')
        ? { directories: [], files: [{ key: 'voice/jp/a.wav', size: 1, lastModified: null }], nextCursor: null }
        : { directories: ['voice/jp/'], files: [], nextCursor: null }
    ))
    const user = userEvent.setup()
    renderBucket('/storage/c1/b1/voice/')
    await screen.findByRole('link', { name: /jp\// })

    await user.click(screen.getByRole('checkbox', { name: '再帰検索' }))
    await user.type(screen.getByRole('searchbox'), 'j')
    await waitFor(() => expect(listMock).toHaveBeenLastCalledWith(expect.objectContaining({ prefix: 'voice/j', recursive: true })))
    await user.click(await screen.findByRole('link', { name: /jp\// }))

    expect(await screen.findByText('a.wav')).toBeInTheDocument()
    expect(screen.getByRole('searchbox')).toHaveValue('')
    expect(screen.getByRole('checkbox', { name: '再帰検索' })).not.toBeChecked()
    expect(listMock).toHaveBeenLastCalledWith(expect.objectContaining({ prefix: 'voice/jp/', recursive: false }))
  })
})

describe('StorageBucket - 容量メトリクスへの導線', () => {
  it('バケットの直下では、見出しの補足にそのバケットの容量メトリクスへのリンクを出す', async () => {
    listMock.mockResolvedValue({ directories: [], files: [], nextCursor: null })
    renderBucket('/storage/c1/b1/')

    expect(await screen.findByRole('link', { name: 'バケット容量メトリクスを見る' }))
      .toHaveAttribute('href', '/storage/c1/?view=capacity&bucket=b1')
  })

  it('接続が容量の計測を許可していないと、リンクを出さない', async () => {
    listMock.mockResolvedValue({ directories: [], files: [], nextCursor: null })
    renderBucket('/storage/c1/b1/', { connection: { ...connectionFixture('c1'), capacityMetricsEnabled: false } })

    await waitFor(() => expect(listMock).toHaveBeenCalled())
    expect(screen.queryByRole('link', { name: 'バケット容量メトリクスを見る' })).toBeNull()
  })
})

describe('StorageBucket - 場所を開けないとき', () => {
  it('バケットが無いと、README・検索・一覧の代わりに API の文とバケット一覧へのリンクだけを出す', async () => {
    listMock.mockRejectedValue(new ApiError({ status: 404, code: 'bucket_not_found', message: 'bucket not found' }))
    renderBucket('/storage/c1/no-such-bucket/')

    expect(await screen.findByRole('link', { name: 'バケット一覧へ' })).toHaveAttribute('href', '/storage/c1/')
    expect(screen.getByRole('alert')).toHaveTextContent('bucket not found')
    expect(screen.queryByText('README の枠')).toBeNull()
    expect(screen.queryByRole('searchbox')).toBeNull()
    expect(screen.queryByRole('table')).toBeNull()
    expect(screen.queryByRole('link', { name: 'バケット容量メトリクスを見る' })).toBeNull()
    expect(screen.queryByRole('button', { name: '再試行' })).toBeNull()
  })

  it('ストレージがキーを受け付けないと、接続を管理できるユーザーには接続設定へのリンクを出す', async () => {
    const message = "the storage does not recognize this connection's access key ID (InvalidAccessKeyId); check the access key ID in the connection settings"
    listMock.mockRejectedValue(new ApiError({ status: 502, code: 'storage_access_denied', message }))
    renderBucket('/storage/c1/b1/voice/')

    expect(await screen.findByRole('link', { name: '接続設定を開く' })).toHaveAttribute('href', '/settings/connections/c1')
    expect(screen.getByRole('alert')).toHaveTextContent(message)
    expect(screen.queryByText('README の枠')).toBeNull()
  })

  it('接続を管理できないユーザーには、接続設定へのリンクを出さない', async () => {
    listMock.mockRejectedValue(new ApiError({ status: 502, code: 'storage_access_denied', message: 'the storage denied this request (AccessDenied)' }))
    renderBucket('/storage/c1/b1/', { canManageConnections: false })

    // 案内に置き換わると README の枠が消える。
    await waitFor(() => expect(screen.queryByText('README の枠')).toBeNull())
    expect(screen.getByRole('alert')).toHaveTextContent('the storage denied this request (AccessDenied)')
    expect(screen.queryByRole('link', { name: '接続設定を開く' })).toBeNull()
  })

  it('開けない場所から移って戻ると、前の案内を使い回さずに取り直す', async () => {
    listMock.mockImplementation(async ({ bucket }: { bucket: string }) => {
      if (bucket === 'gone') throw new ApiError({ status: 404, code: 'bucket_not_found', message: 'bucket not found' })
      return { directories: [], files: [{ key: 'b2-file.txt', size: 1, lastModified: null }], nextCursor: null }
    })
    const user = userEvent.setup()
    renderBucket('/storage/c1/gone/')
    await screen.findByRole('link', { name: 'バケット一覧へ' })

    await user.click(screen.getByRole('link', { name: 'b2 へ' }))
    expect(await screen.findByText('b2-file.txt')).toBeInTheDocument()
    await user.click(screen.getByRole('link', { name: 'gone へ' }))

    await screen.findByRole('link', { name: 'バケット一覧へ' })
    expect(listMock.mock.calls.filter(([options]) => options.bucket === 'gone')).toHaveLength(2)
  })
})

describe('StorageBucket - S3 が止まっているとき', () => {
  it('開いてすぐ失敗すると、検索の帯を出さずにエラーと再試行だけを出し、再試行で戻す', async () => {
    listMock
      .mockRejectedValueOnce(new ApiError({ status: 502, code: 'storage_unavailable', message: 'storage service error' }))
      .mockResolvedValueOnce({ directories: ['voice/jp/'], files: [], nextCursor: null })
    const user = userEvent.setup()
    renderBucket('/storage/c1/b1/voice/')

    const retryButton = await screen.findByRole('button', { name: '再試行' })
    expect(screen.queryByRole('searchbox')).toBeNull()
    expect(screen.queryByRole('checkbox', { name: '再帰検索' })).toBeNull()
    await user.click(retryButton)
    expect(await screen.findByRole('link', { name: /jp\// })).toBeInTheDocument()
    expect(screen.getByRole('searchbox')).toBeInTheDocument()
  })

  // README も同じ理由で失敗するので、一覧の再試行つきのエラーと同じ文を 2 つ並べない。
  it('一覧を読めない間は README を出さず、再試行で読めたら出す', async () => {
    listMock
      .mockRejectedValueOnce(new ApiError({ status: 502, code: 'storage_unavailable', message: 'storage service error' }))
      .mockResolvedValueOnce({ directories: ['voice/jp/'], files: [], nextCursor: null })
    const user = userEvent.setup()
    renderBucket('/storage/c1/b1/voice/')

    const retryButton = await screen.findByRole('button', { name: '再試行' })
    await waitFor(() => expect(screen.queryByRole('region', { name: 'README' })).toBeNull())
    await user.click(retryButton)
    expect(await screen.findByRole('region', { name: 'README' })).toBeInTheDocument()
  })
})

describe('StorageBucket - 一覧だけが止められているとき', () => {
  // 送り直しても同じ答えになる失敗は一覧だけの事情で、README は読める。
  it('一覧が 4xx で失敗しても、README は出す', async () => {
    listMock.mockRejectedValue(new ApiError({ status: 403, code: 'capability_disabled', message: '"List" is disabled for this connection' }))
    renderBucket('/storage/c1/b1/voice/')
    expect(await screen.findByText('"List" is disabled for this connection')).toBeInTheDocument()
    // 一覧が親へ知らせる effect を流し終えてから確かめる。
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)) })
    expect(screen.getByRole('region', { name: 'README' })).toBeInTheDocument()
  })
})

describe('StorageBucket - README に渡す「この場所が空か」', () => {
  it('オブジェクトが 1 つも無い場所では、空と渡す (README を作らせない)', async () => {
    listMock.mockResolvedValue({ directories: [], files: [], nextCursor: null })
    renderBucket('/storage/c1/b1/no-such-dir/')
    expect(await screen.findByText('空か: true')).toBeInTheDocument()
  })

  it('一覧を読み終えるまでは分からないと渡し、読めたら空でないと渡す', async () => {
    listMock.mockResolvedValue({ directories: ['voice/jp/'], files: [], nextCursor: null })
    renderBucket('/storage/c1/b1/voice/')
    expect(screen.getByText('空か: undefined')).toBeInTheDocument()
    expect(await screen.findByText('空か: false')).toBeInTheDocument()
  })

  it('検索して何も当たらなくても、空とは渡さない', async () => {
    listMock.mockImplementation(async ({ prefix }: { prefix: string }) => (
      prefix === 'voice/'
        ? { directories: ['voice/jp/'], files: [], nextCursor: null }
        : { directories: [], files: [], nextCursor: null }
    ))
    const user = userEvent.setup()
    renderBucket('/storage/c1/b1/voice/')
    await screen.findByText('空か: false')

    await user.type(screen.getByRole('searchbox'), 'zz')
    await screen.findByText(/「zz」で始まる名前はありません/)
    // 一覧が親へ知らせる effect を流し終えてから確かめる。
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)) })
    expect(screen.getByText('空か: false')).toBeInTheDocument()
  })
})

