import { CONNECTION_SETTINGS_FIXTURE, PRICING_FIXTURE, STORAGE_CACHE_FIXTURE } from '../lib/api/fixtures'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { api } from '../lib/api/client'
import type { Connection } from '../lib/api/types'
import { ConnectionContext } from '../lib/connectionContext'
import { copyText } from '@mado/design-system/clipboard'
import StorageIndex from './StorageIndex'
import { ALL_CAPABILITIES_ON } from '../lib/api/types'
import { SignedInAs } from '../tests/SignedInAs'
import type { BuiltInRole } from '../tests/authAsRole'

vi.mock('@mado/design-system/clipboard', () => ({
  copyText: vi.fn(async () => true),
}))

afterEach(() => vi.restoreAllMocks())

// StorageIndex.tags.test.tsx と同じ Provider 構成 (ConnectionSwitcher が
// useConnection() を呼ぶため Provider 配下でないと例外になる)。
const connection: Connection = {
  id: 'c1',
  name: 'c1',
  endpoint: 'https://example.com',
  region: 'auto',
  accessKeyIdMasked: '****',
  forcePathStyle: true,
  listObjectsVersion: 'v2',
  capabilities: ALL_CAPABILITIES_ON,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  isDefault: false,
  visibility: { mode: 'public', allowedUsers: [] },
  ...CONNECTION_SETTINGS_FIXTURE,
  scanEnabled: true,
  listCacheTtlSec: 86400,
  pricing: PRICING_FIXTURE,
}

function mountWithOneBucket({ role = 'curator', connectionValue = connection }: { role?: BuiltInRole; connectionValue?: Connection } = {}) {
  vi.spyOn(api, 'buckets').mockResolvedValue({ buckets: [{ name: 'bkt-1', creationDate: null }], cache: STORAGE_CACHE_FIXTURE })
  vi.spyOn(api, 'favorites').mockResolvedValue([])
  vi.spyOn(api, 'tags').mockResolvedValue([])
  vi.spyOn(api, 'tagAssignments').mockResolvedValue({})
  vi.spyOn(api, 'settings').mockResolvedValue({})
  vi.spyOn(api, 'lastFetched', 'get').mockReturnValue({
    list: () => null, readme: () => null, tar: () => null, buckets: () => null,
  })
  return render(
    <MemoryRouter>
      <SignedInAs role={role}>
        <ConnectionContext.Provider value={connectionValue}>
          <StorageIndex connectionId="c1" />
        </ConnectionContext.Provider>
      </SignedInAs>
    </MemoryRouter>,
  )
}

describe('StorageIndex バケット行の ⋯ メニュー', () => {
  it('接続トップに容量メトリクスへの導線を表示する', async () => {
    mountWithOneBucket()
    const link = await screen.findByRole('link', { name: 'バケット容量メトリクスを見る' })
    expect(link).toHaveAttribute('href', '/?view=capacity')
  })

  // 判断は容量メトリクスの画面の帯と同じ。配下の走査を止めた接続も、メトリクス集計だけを止めた接続も出さない。
  it.each([
    ['配下の走査', { scanEnabled: false }],
    ['メトリクス集計', { capacityMetricsEnabled: false }],
  ])('接続が%sを許可していないと、容量メトリクスへの導線を出さない', async (_name, settings) => {
    mountWithOneBucket({ connectionValue: { ...connection, ...settings } })
    await screen.findByText('bkt-1')

    expect(screen.queryByRole('link', { name: 'バケット容量メトリクスを見る' })).toBeNull()
  })

  it('タグを付ける操作と URL コピーを 1 つのメニューにまとめて出す', async () => {
    const user = userEvent.setup()
    mountWithOneBucket()
    await waitFor(() => expect(screen.getByText('bkt-1')).toBeInTheDocument())

    await user.click(screen.getByRole('button', { name: 'bkt-1の操作' }))

    expect(screen.getByRole('menuitem', { name: 'タグを付ける' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: /Web URLをコピー/ })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: /S3 URLをコピー/ })).toBeInTheDocument()
  })

  it('タグを変える権限が無い人には、メニューに「タグを付ける」を出さない', async () => {
    const user = userEvent.setup()
    mountWithOneBucket({ role: 'viewer' })
    await user.click(await screen.findByRole('button', { name: 'bkt-1の操作' }))
    expect(screen.queryByRole('menuitem', { name: 'タグを付ける' })).toBeNull()
    expect(screen.getByRole('menuitem', { name: /S3 URLをコピー/ })).toBeInTheDocument()
  })

  it('S3 URL はパンくずと同じ末尾スラッシュ付きの形でコピーする', async () => {
    const user = userEvent.setup()
    mountWithOneBucket()
    await waitFor(() => expect(screen.getByText('bkt-1')).toBeInTheDocument())

    await user.click(screen.getByRole('button', { name: 'bkt-1の操作' }))
    await user.click(screen.getByRole('menuitem', { name: /S3 URLをコピー/ }))

    // Breadcrumb は prefix='' のとき `s3://<bucket>/` を出す。バケット一覧も同形に揃える。
    expect(copyText).toHaveBeenCalledWith('s3://bkt-1/')
  })

  it('Web URL はバケット直下を指す絶対 URL をコピーする', async () => {
    const user = userEvent.setup()
    mountWithOneBucket()
    await waitFor(() => expect(screen.getByText('bkt-1')).toBeInTheDocument())

    await user.click(screen.getByRole('button', { name: 'bkt-1の操作' }))
    await user.click(screen.getByRole('menuitem', { name: /Web URLをコピー/ }))

    expect(copyText).toHaveBeenCalledWith(`${window.location.origin}/storage/c1/bkt-1/`)
  })

  it('メニューの「タグを付ける」から TagPicker を開ける', async () => {
    const user = userEvent.setup()
    mountWithOneBucket()
    await waitFor(() => expect(screen.getByText('bkt-1')).toBeInTheDocument())

    await user.click(screen.getByRole('button', { name: 'bkt-1の操作' }))
    await user.click(screen.getByRole('menuitem', { name: 'タグを付ける' }))

    expect(await screen.findByRole('dialog')).toBeInTheDocument()
  })

  // 名前の文字列だけが当たり判定だと狭くて押しづらいので、名前の列全体をリンクにしている
  // (ほかの列は行のクリックで開く)。
  it('バケット名のリンクが名前の列全体を覆う当たり判定を持つ', async () => {
    mountWithOneBucket()
    await waitFor(() => expect(screen.getByText('bkt-1')).toBeInTheDocument())

    // 広げる指定はstyles/storage.cssにある（.bucket-name > a::afterを名前の列.bucket-col-nameいっぱいにする）。
    // jsdomはCSSを当てないので、その指定が前提にしている組み立てを確かめる。
    const link = screen.getByRole('link', { name: 'bkt-1' })
    expect(link.parentElement).toHaveClass('bucket-name')
    expect(link.closest('td')).toHaveClass('bucket-col-name')
  })

  it('独立した 🏷 ボタンは廃止して ⋯ に統合されている', async () => {
    mountWithOneBucket()
    await waitFor(() => expect(screen.getByText('bkt-1')).toBeInTheDocument())

    // 行に生える操作のボタンは ⋯ ひとつだけ (旧 aria-label='タグを編集' の裸ボタンは無い)。
    expect(screen.queryByRole('button', { name: 'タグを編集' })).not.toBeInTheDocument()
  })
})
