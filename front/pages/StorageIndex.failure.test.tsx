import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '@mado/design-system/http'
import { api } from '../lib/api/client'
import { AuthContext } from '../lib/auth-context'
import { AUTH_FIXTURE } from '../lib/auth-fixture'
import { ConnectionContext } from '../lib/connectionContext'
import { connectionFixture } from '../tests/connectionFixture'
import StorageIndex from './StorageIndex'

afterEach(() => vi.restoreAllMocks())

function mountWithBucketsFailure(failure: Error, { canManageConnections = true } = {}) {
  vi.spyOn(api, 'buckets').mockRejectedValue(failure)
  vi.spyOn(api, 'favorites').mockResolvedValue([])
  vi.spyOn(api, 'tags').mockResolvedValue([])
  vi.spyOn(api, 'tagAssignments').mockResolvedValue({})
  vi.spyOn(api, 'settings').mockResolvedValue({})
  vi.spyOn(api, 'listConnections').mockResolvedValue([])
  vi.spyOn(api, 'lastFetched', 'get').mockReturnValue({
    list: () => null, readme: () => null, tar: () => null, buckets: () => null,
  })
  const auth = canManageConnections ? AUTH_FIXTURE : { ...AUTH_FIXTURE, user: { ...AUTH_FIXTURE.user!, permissions: [] } }
  return render(
    <AuthContext.Provider value={auth}>
      <MemoryRouter>
        <ConnectionContext.Provider value={connectionFixture('c1')}>
          <StorageIndex connectionId="c1" />
        </ConnectionContext.Provider>
      </MemoryRouter>
    </AuthContext.Provider>,
  )
}

const ACCESS_DENIED = new ApiError({
  status: 502, code: 'storage_access_denied',
  message: 'The storage rejected the access key. Check the access key ID in the connection settings.',
})

describe('StorageIndex - バケットの一覧を取れないとき', () => {
  it('キーが通らないと、API の文に接続設定へのリンクを添える', async () => {
    mountWithBucketsFailure(ACCESS_DENIED)
    expect(await screen.findByText(ACCESS_DENIED.message)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '接続設定を開く' })).toHaveAttribute('href', '/settings/connections/c1')
    expect(screen.queryByText('バケットが見つかりません。')).toBeNull()
  })

  it('接続を管理できないユーザーには、接続設定へのリンクを出さない', async () => {
    mountWithBucketsFailure(ACCESS_DENIED, { canManageConnections: false })
    expect(await screen.findByText(ACCESS_DENIED.message)).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: '接続設定を開く' })).toBeNull()
  })

  it('S3 が止まっているだけなら、接続設定へは案内しない', async () => {
    mountWithBucketsFailure(new ApiError({ status: 502, code: 'storage_unavailable', message: 'storage service error' }))
    expect(await screen.findByText('storage service error')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: '接続設定を開く' })).toBeNull()
  })
})
