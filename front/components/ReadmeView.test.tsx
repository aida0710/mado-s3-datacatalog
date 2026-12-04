import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { ApiError } from '@mado/design-system/http'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ReadmeView } from './ReadmeView'

vi.mock('../lib/api/client', () => ({
  api: {
    readme: vi.fn(),
    invalidateReadme: vi.fn(),
    lastFetched: { readme: vi.fn(() => null) },
  },
}))

import { api } from '../lib/api/client'
import { SignedInAs } from '../tests/SignedInAs'
import { type BuiltInRole } from '../tests/authAsRole'

const readmeMock = api.readme as ReturnType<typeof vi.fn>

// jsdom はレイアウトを行わず scrollHeight / clientHeight は常に 0 を返す。
// 折りたたみ判定 (scrollHeight > clientHeight) を効かせるため prototype を差し替える。
let origScroll: PropertyDescriptor | undefined
let origClient: PropertyDescriptor | undefined
function mockHeights(scroll: number, client: number): void {
  Object.defineProperty(HTMLElement.prototype, 'scrollHeight', { configurable: true, get: () => scroll })
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => client })
}

beforeEach(() => {
  origScroll = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollHeight')
  origClient = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientHeight')
})

afterEach(() => {
  if (origScroll) Object.defineProperty(HTMLElement.prototype, 'scrollHeight', origScroll)
  else delete (HTMLElement.prototype as unknown as Record<string, unknown>).scrollHeight
  if (origClient) Object.defineProperty(HTMLElement.prototype, 'clientHeight', origClient)
  else delete (HTMLElement.prototype as unknown as Record<string, unknown>).clientHeight
  vi.clearAllMocks()
})

function renderView(role: BuiltInRole = 'curator') {
  return render(
    <SignedInAs role={role}>
      <MemoryRouter>
        <ReadmeView connectionId="c" bucket="b" prefix="p/" />
      </MemoryRouter>
    </SignedInAs>,
  )
}

describe('ReadmeView - 折りたたみのフェード', () => {
  it('README が折りたたみの高さに収まれば下端のフェードを出さない', async () => {
    mockHeights(100, 100) // scrollHeight == clientHeight → 収まっている (= 短い README)
    readmeMock.mockResolvedValue({ exists: true, body: '# short' })
    const { container } = renderView()
    await screen.findByRole('heading', { name: 'short' })
    const body = container.querySelector('.markdown-body')!
    // クリップ (max-height) 自体は維持しつつ、もや (is-faded) は出さない。
    await waitFor(() => expect(body.className).not.toContain('is-faded'))
    expect(body.className).toContain('is-collapsed')
  })

  it('README が折りたたみの高さを超えるときだけ下端のフェードを出す', async () => {
    mockHeights(1000, 100) // scrollHeight > clientHeight → あふれている (= 長い README)
    readmeMock.mockResolvedValue({ exists: true, body: '# long' })
    const { container } = renderView()
    await screen.findByRole('heading', { name: 'long' })
    const body = container.querySelector('.markdown-body')!
    await waitFor(() => expect(body.className).toContain('is-faded'))
  })
})

describe('ReadmeView - 取得の失敗', () => {
  it('README を読み込めないと、「README なし」や作成の導線を出さず、理由と再試行を出す', async () => {
    readmeMock.mockRejectedValue(new Error('upstream timeout'))
    renderView()

    expect(await screen.findByRole('alert')).toHaveTextContent('READMEを読み込めませんでした（upstream timeout）')
    expect(screen.getByRole('button', { name: '再試行' })).toBeInTheDocument()
    expect(screen.queryByText('README なし')).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /作成|編集/ })).not.toBeInTheDocument()
  })

  it('再試行して読み込めれば、本文と編集の導線を出す', async () => {
    readmeMock
      .mockRejectedValueOnce(new Error('upstream timeout'))
      .mockResolvedValueOnce({ exists: true, body: '# docs' })
    const user = userEvent.setup()
    renderView()

    await user.click(await screen.findByRole('button', { name: '再試行' }))

    expect(await screen.findByRole('heading', { name: 'docs' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /編集/ })).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('送り直しても直らない失敗 (4xx) には、再試行を出さない', async () => {
    readmeMock.mockRejectedValue(new ApiError({ status: 403, code: 'capability_disabled', message: '"README" is disabled for this connection' }))
    renderView()

    expect(await screen.findByRole('alert')).toHaveTextContent('"README" is disabled for this connection')
    expect(screen.queryByRole('button', { name: '再試行' })).not.toBeInTheDocument()
  })

  it('バケットが無いなど場所そのものを開けない失敗は、一覧の側で 1 つにまとめて出すので、README の欄を出さない', async () => {
    readmeMock.mockRejectedValue(new ApiError({ status: 404, code: 'bucket_not_found', message: 'bucket not found' }))
    const { container } = renderView()

    await waitFor(() => expect(readmeMock).toHaveBeenCalled())
    await act(async () => { await readmeMock.mock.results[0]?.value.catch(() => {}) })
    expect(container.querySelector('.readme-panel')).toBeNull()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})

describe('ReadmeView - 権限', () => {
  it('README を編集できないユーザーには、作成と編集の導線を出さない', async () => {
    readmeMock.mockResolvedValue({ exists: false, has_history: false })
    renderView('viewer')

    expect(await screen.findByText('READMEはありません。')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'READMEを作成' })).not.toBeInTheDocument()
  })

  it('README があっても、編集できないユーザーには編集の導線を出さない', async () => {
    readmeMock.mockResolvedValue({ exists: true, body: '# docs', has_history: false })
    renderView('operator')

    expect(await screen.findByRole('heading', { name: 'docs' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /編集/ })).not.toBeInTheDocument()
  })
})

describe('ReadmeView - README が無いとき・空のとき', () => {
  it('README が無ければ、本文の欄に「READMEを作成」を出し、履歴が無ければ履歴の入口を出さない', async () => {
    readmeMock.mockResolvedValue({ exists: false, has_history: false })
    renderView()
    expect(await screen.findByText('READMEはありません。')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'READMEを作成' })).toHaveAttribute('href', '/storage/c/edit-readme/b/p/')
    expect(screen.queryByRole('button', { name: '履歴' })).not.toBeInTheDocument()
  })

  it('README を消したあとも履歴があれば、履歴の入口を残す', async () => {
    readmeMock.mockResolvedValue({ exists: false, has_history: true })
    renderView()
    expect(await screen.findByRole('button', { name: '履歴' })).toBeInTheDocument()
  })

  it('0 バイトの README は「README なし」と区別して空だと出す', async () => {
    readmeMock.mockResolvedValue({ exists: true, body: '', last_editor: null, last_edited_at: null, size_bytes: 0, has_history: false })
    renderView()
    expect(await screen.findByText('READMEは空です。')).toBeInTheDocument()
    expect(screen.queryByText('READMEはありません。')).not.toBeInTheDocument()
  })

  it('最終編集者に日時を添える', async () => {
    readmeMock.mockResolvedValue({
      exists: true, body: '# docs', last_editor: 'tanaka', last_edited_at: '2026-09-29T01:00:00Z', size_bytes: 6, has_history: true,
    })
    const { container } = renderView()
    await screen.findByRole('heading', { name: 'docs' })
    expect(container.querySelector('time')).toHaveAttribute('dateTime', '2026-09-29T01:00:00Z')
  })

  it('オブジェクトの無いパスでは、README も履歴も無ければ欄ごと出さない (打ち間違えた URL に README を作らせない)', async () => {
    readmeMock.mockResolvedValue({ exists: false, has_history: false })
    const { container } = render(
      <SignedInAs role="curator">
        <MemoryRouter>
          <ReadmeView connectionId="c" bucket="b" prefix="typo/" directoryIsEmpty />
        </MemoryRouter>
      </SignedInAs>,
    )
    await waitFor(() => expect(readmeMock).toHaveBeenCalled())
    // 読み込み中も欄は出ないので、応答を受け取り終えてから確かめる。
    await act(async () => { await readmeMock.mock.results[0]?.value })
    expect(container.querySelector('.readme-panel')).toBeNull()
    expect(screen.queryByRole('link', { name: 'READMEを作成' })).not.toBeInTheDocument()
  })

  it('空のバケットの直下では README を作れる', async () => {
    readmeMock.mockResolvedValue({ exists: false, has_history: false })
    render(
      <SignedInAs role="curator">
        <MemoryRouter>
          <ReadmeView connectionId="c" bucket="b" prefix="" directoryIsEmpty />
        </MemoryRouter>
      </SignedInAs>,
    )
    expect(await screen.findByRole('link', { name: 'READMEを作成' })).toBeInTheDocument()
  })
})
