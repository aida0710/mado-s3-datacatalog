import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '../lib/api/client'
import { clearAllCaches } from '../lib/api/cache'
import { ConnectionContext } from '../lib/connectionContext'
import { connectionFixture } from '../tests/connectionFixture'
import ReadmeEditPage from './ReadmeEditPage'
import { SignedInAs } from '../tests/SignedInAs'
import { type BuiltInRole } from '../tests/authAsRole'

// Monaco は jsdom で動かないので、本文を見られる textarea に差し替える。左の一覧からの挿入を確かめられるよう、
// ref の insertAtCursor はカーソルの位置に入れてフォーカスを移す (Monaco と同じ)。
vi.mock('../components/MonacoMarkdownEditor', async () => {
  const { forwardRef, useImperativeHandle, useRef } = await import('react')
  return {
    MonacoMarkdownEditor: forwardRef<unknown, { value: string; onChange: (value: string) => void; ariaLabel: string }>(
      function MonacoMarkdownEditorStub({ value, onChange, ariaLabel }, ref) {
        const textarea = useRef<HTMLTextAreaElement>(null)
        useImperativeHandle(ref, () => ({
          insertAtCursor(text: string) {
            const element = textarea.current!
            const cursor = element.selectionStart
            onChange(element.value.slice(0, cursor) + text + element.value.slice(element.selectionEnd))
            element.focus()
          },
          isCursorAtLineStart: () => false,
          focus: () => textarea.current?.focus(),
        }))
        return <textarea ref={textarea} aria-label={ariaLabel} value={value} onChange={event => onChange(event.target.value)} />
      },
    ),
  }
})

const README_PATH = '/api/internal/storage/c/readme'
const VERSION_PATH = '/api/internal/storage/c/readme/history/7'
const README_CACHE_KEY = 'mado.cache.readme:readme|c|b|docs/'

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function readmeBody(body: string) {
  return { exists: true, body, last_editor: 'aida', last_edited_at: '2026-09-29T01:00:00Z', size_bytes: body.length, has_history: true }
}

function historyVersion(overrides: { bucket?: string; prefix?: string } = {}) {
  return {
    id: 7, bucket: 'b', prefix: 'docs/', body: '前のバージョンの本文',
    editor: 'tanaka', edited_at: '2026-09-28T01:00:00Z', size_bytes: 30, ...overrides,
  }
}

// README の GET だけ readmeResponses を順に返す。履歴のバージョン 7 は versionResponse を返す。
// ほか（接続一覧・左ペインの一覧）は 404 にする。
function stubServer(readmeResponses: Array<() => Response>, versionResponse?: () => Response) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const path = String(input).split('?')[0]
    if (path === VERSION_PATH && versionResponse) return versionResponse()
    if (path !== README_PATH) return json(404, { error: 'not found', code: 'not_found' })
    const next = readmeResponses.shift()
    return next ? next() : json(500, { error: 'no more responses', code: 'internal_error' })
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

// EditorShell の useBlocker は data router を要求する。
function renderReadmeEditPage(url = '/storage/c/edit-readme/b/docs/', role: BuiltInRole = 'curator') {
  const router = createMemoryRouter(
    [{ path: '/storage/c/edit-readme/:bucket/*', element: <ReadmeEditPage connectionId="c" /> }],
    { initialEntries: [url] },
  )
  return render(
    <SignedInAs role={role}>
      <ConnectionContext.Provider value={connectionFixture('c')}>
        <RouterProvider router={router} />
      </ConnectionContext.Provider>
    </SignedInAs>,
  )
}

beforeEach(() => {
  localStorage.clear()
  clearAllCaches()
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('ReadmeEditPage — 編集の元にする本文', () => {
  it('ブラウザに 6 時間以内のキャッシュがあっても、サーバーの最新の本文から編集を始める', async () => {
    localStorage.setItem(README_CACHE_KEY, JSON.stringify({
      value: readmeBody('古い本文'),
      expiresAt: Date.now() + 60 * 60 * 1000,
    }))
    stubServer([() => json(200, readmeBody('ほかの人が更新した本文'))])
    renderReadmeEditPage()

    expect(await screen.findByLabelText('README本文（Markdown）')).toHaveValue('ほかの人が更新した本文')
  })

  it('README を読み込めないと、空のエディタを開かず、理由と再試行を出す', async () => {
    stubServer([() => json(502, { error: 'upstream timeout', code: 'storage_unavailable' })])
    renderReadmeEditPage()

    expect(await screen.findByRole('alert')).toHaveTextContent('READMEを読み込めませんでした（upstream timeout）')
    expect(screen.getByText('既存の本文を上書きしないよう、読み込めるまで編集できません。')).toBeInTheDocument()
    expect(screen.queryByLabelText('README本文（Markdown）')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '保存' })).not.toBeInTheDocument()
  })

  it('再試行して読み込めれば、既存の本文でエディタを開く', async () => {
    stubServer([
      () => json(502, { error: 'upstream timeout', code: 'storage_unavailable' }),
      () => json(200, readmeBody('既存の本文')),
    ])
    const user = userEvent.setup()
    renderReadmeEditPage()

    await user.click(await screen.findByRole('button', { name: '再試行' }))

    expect(await screen.findByLabelText('README本文（Markdown）')).toHaveValue('既存の本文')
  })

  it('バケットが無いなど送り直しても直らない失敗には、再試行を出さない', async () => {
    stubServer([() => json(404, { error: 'bucket not found', code: 'bucket_not_found' })])
    renderReadmeEditPage()

    expect(await screen.findByRole('alert')).toHaveTextContent('bucket not found')
    expect(screen.queryByRole('button', { name: '再試行' })).not.toBeInTheDocument()
  })
})

describe('ReadmeEditPage — 権限', () => {
  it('README を編集できないユーザーが URL を直に開くと、本文を読まずに要る権限を知らせる', async () => {
    const fetchMock = stubServer([() => json(200, readmeBody('既存の本文'))])
    renderReadmeEditPage('/storage/c/edit-readme/b/docs/', 'viewer')

    expect(screen.getByRole('status')).toHaveTextContent('この操作には「README: 編集」の権限が必要です。')
    expect(screen.queryByLabelText('README本文（Markdown）')).not.toBeInTheDocument()
    expect(fetchMock.mock.calls.map(([input]) => String(input).split('?')[0])).not.toContain(README_PATH)
  })

  it('編集できないときも、README のあるディレクトリの一覧へ戻るボタンを出す', () => {
    stubServer([() => json(200, readmeBody('既存の本文'))])
    renderReadmeEditPage('/storage/c/edit-readme/b/docs/', 'viewer')

    expect(screen.getByRole('link', { name: '一覧へ戻る' })).toHaveAttribute('href', '/storage/c/b/docs/')
  })
})

describe('ReadmeEditPage — 履歴のバージョンを読み込む', () => {
  it('?version= のバージョンの本文から編集を始め、読み込んだことを知らせる', async () => {
    stubServer([() => json(200, readmeBody('今の本文'))], () => json(200, historyVersion()))
    renderReadmeEditPage('/storage/c/edit-readme/b/docs/?version=7')

    expect(await screen.findByLabelText('README本文（Markdown）')).toHaveValue('前のバージョンの本文')
    expect(screen.getByText(/tanakaが.*に保存したバージョンを読み込みました。/)).toBeInTheDocument()
  })

  it('別の場所の README のバージョンなら、編集を始めない', async () => {
    stubServer([() => json(200, readmeBody('今の本文'))], () => json(200, historyVersion({ prefix: 'other/' })))
    renderReadmeEditPage('/storage/c/edit-readme/b/docs/?version=7')

    expect(await screen.findByRole('alert')).toHaveTextContent('指定したバージョンは、このREADMEのものではありません。')
    expect(screen.queryByLabelText('README本文（Markdown）')).not.toBeInTheDocument()
  })
})

describe('ReadmeEditPage — 見出し', () => {
  it('接続・バケット・ディレクトリのパンくずを出す', async () => {
    stubServer([() => json(200, readmeBody('本文'))])
    renderReadmeEditPage()
    await screen.findByLabelText('README本文（Markdown）')
    const crumbs = screen.getByRole('navigation', { name: 'パンくず' })
    expect(within(crumbs).getAllByRole('link').map(link => link.getAttribute('href')))
      .toEqual(['/storage/c/', '/storage/c/b/', '/storage/c/b/docs/'])
  })
})

describe('ReadmeEditPage — プレビュー', () => {
  it('プレビュー中に左の一覧を押すと、編集に戻してカーソルの位置にリンクを入れる', async () => {
    stubServer([() => json(200, readmeBody('前後'))])
    vi.spyOn(api, 'list').mockResolvedValue({
      directories: [], files: [{ key: 'docs/spec.md', size: 1, lastModified: null }], nextCursor: null,
      cache: { fetchedAt: '2026-09-16T00:00:00.000Z', expiresAt: '2026-09-17T00:00:00.000Z', hit: false },
    })
    const user = userEvent.setup()
    renderReadmeEditPage()
    const editor = await screen.findByLabelText<HTMLTextAreaElement>('README本文（Markdown）')
    editor.setSelectionRange(1, 1)

    await user.click(screen.getByRole('button', { name: 'プレビュー' }))
    await user.click(await screen.findByRole('button', { name: /spec\.md/ }))

    expect(screen.getByRole('button', { name: '編集' })).toHaveAttribute('aria-pressed', 'true')
    expect(editor).toBeVisible()
    expect(editor).toHaveValue('前[spec.md](./spec.md)後')
    expect(editor).toHaveFocus()
  })
})
