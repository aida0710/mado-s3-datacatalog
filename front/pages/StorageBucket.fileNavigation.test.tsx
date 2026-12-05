import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import StorageBucket from './StorageBucket'
import type { PreviewFileNavigation } from '../components/PreviewDrawer'
import { ConnectionContext } from '../lib/connectionContext'
import { connectionFixture } from '../tests/connectionFixture'

vi.mock('../lib/api/client', () => ({
  api: {
    list: vi.fn(async () => ({
      directories: ['sub/'],
      files: ['a.txt', 'b.txt', 'c.txt'].map(key => ({ key, size: 1, lastModified: null })),
      nextCursor: null,
    })),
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
vi.mock('../components/Breadcrumb', () => ({ Breadcrumb: () => null }))
vi.mock('../components/ReadmeView', () => ({ ReadmeView: () => null }))
// ドロワーは、渡された前後の操作をボタンにするだけの代わりにする (ボタンの見た目は PreviewDrawer のテストで見る)。
vi.mock('../components/PreviewDrawer', () => ({
  PreviewDrawer: ({ k, fileNavigation }: { k: string | null; fileNavigation?: PreviewFileNavigation }) => (
    k === null ? null : (
      <aside>
        <p>{`開いている: ${k}`}</p>
        {fileNavigation && (
          <>
            <button type="button" disabled={!fileNavigation.onPrevious} onClick={fileNavigation.onPrevious}>前</button>
            <button type="button" disabled={!fileNavigation.onNext} onClick={fileNavigation.onNext}>次</button>
          </>
        )}
      </aside>
    )
  ),
}))

afterEach(() => vi.restoreAllMocks())

/** 一覧とプレビューが横に並ぶ幅 (900px 以上) にする。積まれる幅では ↑↓ でプレビューを追わない。 */
function setSideBySideViewport() {
  vi.spyOn(window, 'matchMedia').mockImplementation(query => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  }))
}

function renderBucket(path: string) {
  const router = createMemoryRouter(
    [{
      path: '/storage/c1/:bucket/*',
      element: <ConnectionContext.Provider value={connectionFixture('c1')}><StorageBucket connectionId="c1" /></ConnectionContext.Provider>,
    }],
    { initialEntries: ['/storage/c1/b1/', path] },
  )
  render(<RouterProvider router={router} />)
  return router
}

function rowOf(name: string): HTMLElement {
  const row = screen.getByTitle(name).closest('tr')
  if (!row) throw new Error(`row not found: ${name}`)
  return row
}

describe('StorageBucket - プレビューで隣のファイルへ移る', () => {
  it('ドロワーの前後のボタンは、一覧の並びで隣の見せられるファイルを開き、履歴を積まない', async () => {
    setSideBySideViewport()
    const user = userEvent.setup()
    const router = renderBucket('/storage/c1/b1/?preview=a.txt')
    expect(await screen.findByRole('button', { name: '前' })).toBeDisabled()

    await user.click(screen.getByRole('button', { name: '次' }))
    await user.click(screen.getByRole('button', { name: '次' }))

    expect(screen.getByText('開いている: c.txt')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '次' })).toBeDisabled()
    expect(router.state.historyAction).toBe('REPLACE')
    // 戻るで、プレビューを開く前の画面 (一覧) へ戻る。
    await router.navigate(-1)
    expect(router.state.location.search).toBe('')
  })

  it('一覧の行で ↓ を押して開いたファイルも、履歴を積まない', async () => {
    setSideBySideViewport()
    const router = renderBucket('/storage/c1/b1/?preview=a.txt')
    await screen.findByTitle('a.txt')

    fireEvent.keyDown(rowOf('a.txt'), { key: 'ArrowDown' })

    expect(await screen.findByText('開いている: b.txt')).toBeInTheDocument()
    expect(router.state.historyAction).toBe('REPLACE')
  })

  it('一覧の行を押して開いたときは履歴を積み、戻るで閉じられる', async () => {
    setSideBySideViewport()
    const user = userEvent.setup()
    const router = renderBucket('/storage/c1/b1/')
    await user.click(await screen.findByTitle('b.txt'))

    expect(screen.getByText('開いている: b.txt')).toBeInTheDocument()
    expect(router.state.historyAction).toBe('PUSH')
  })

  it('開いているファイルが一覧に無いときは、前後のボタンを出さない', async () => {
    setSideBySideViewport()
    renderBucket('/storage/c1/b1/?preview=other%2Fz.txt')
    await screen.findByTitle('a.txt')
    expect(screen.getByText('開いている: other/z.txt')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '次' })).toBeNull()
  })
})
