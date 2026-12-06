import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PREVIEW_DRAWER_ID } from '../lib/previewFocus'
import { PreviewDrawer } from './PreviewDrawer'

// 本文の中身は、テストごとに入れ替える (Escape を自分で使うダイアログを置くため)。
const previewBody = vi.hoisted(() => ({ render: (): React.ReactNode => <p>text body</p> }))
vi.mock('./PreviewText', () => ({ PreviewText: () => previewBody.render() }))
// 画像の本文は ImageView が自分で取得する。tar の中のファイルを開くダイアログは、本文の先頭だけを読む。
vi.mock('../lib/api/http', async importOriginal => ({
  ...await importOriginal<typeof import('../lib/api/http')>(),
  fetchApiResponse: vi.fn(async () => ({ blob: async () => new Blob([new Uint8Array(2048)], { type: 'image/png' }) })),
}))

function setViewportNarrow(narrow: boolean) {
  vi.spyOn(window, 'matchMedia').mockImplementation(query => ({
    matches: narrow,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  }))
}

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn()
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo
  URL.createObjectURL = vi.fn(() => 'blob:image')
  URL.revokeObjectURL = vi.fn()
  previewBody.render = () => <p>text body</p>
})

afterEach(() => {
  vi.restoreAllMocks()
})

/**
 * 上部バー・一覧の表 (EntryTable と同じく、開いている間は aria-controls でドロワーを指す)・ドロワーを並べる。
 * 行を押すと開き、閉じると k が null に戻る (StorageBucket と同じ)。
 */
function Page({ initialKey = null }: { initialKey?: string | null }) {
  const [k, setK] = useState<string | null>(initialKey)
  return (
    <div data-testid="app-shell">
      <button type="button">上部バーのボタン</button>
      <main>
        <table aria-controls={k ? PREVIEW_DRAWER_ID : undefined}>
          <tbody>
            <tr tabIndex={0} aria-current={k === 'samples/config.yaml' ? 'true' : undefined} onClick={() => setK('samples/config.yaml')} data-testid="row">
              <td>config.yaml</td>
            </tr>
          </tbody>
        </table>
        <PreviewDrawer connectionId="c" bucket="b" k={k} onClose={() => setK(null)} fileNavigation={{ onNext: () => {} }} />
      </main>
    </div>
  )
}

function openFromRow() {
  const row = screen.getByTestId('row')
  row.focus()
  fireEvent.click(row)
  return row
}

const sheet = () => screen.getByRole('dialog', { name: 'samples/config.yaml' })
const backdrop = () => document.querySelector('.drawer-sheet-backdrop')

describe('PreviewDrawer - 900px 未満 (画面下からのシート)', () => {
  it('開くと、ページを送らずに見出しへフォーカスを移し、モーダルのダイアログとして名前を持つ', () => {
    setViewportNarrow(true)
    render(<Page />)
    openFromRow()
    expect(sheet()).toHaveAttribute('aria-modal', 'true')
    expect(screen.getByRole('heading', { name: 'samples/config.yaml' })).toHaveFocus()
    expect(Element.prototype.scrollIntoView).not.toHaveBeenCalled()
    expect(window.scrollTo).not.toHaveBeenCalled()
  })

  it('開いている間は、シートと後ろの幕のほか (上部バー・一覧) を inert にし、閉じたら外す', () => {
    setViewportNarrow(true)
    render(<Page />)
    openFromRow()
    expect(screen.getByRole('button', { name: '上部バーのボタン', hidden: true })).toHaveAttribute('inert')
    expect(screen.getByRole('table', { hidden: true })).toHaveAttribute('inert')
    expect(sheet().closest('[inert]')).toBeNull()
    expect(backdrop()?.closest('[inert]')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'プレビューを閉じる' }))
    expect(document.querySelectorAll('[inert]')).toHaveLength(0)
  })

  it('開いている間に足された要素 (画面下のドックなど) も inert にする', async () => {
    setViewportNarrow(true)
    render(<Page />)
    openFromRow()
    const dock = document.createElement('div')
    screen.getByTestId('app-shell').append(dock)
    await waitFor(() => expect(dock).toHaveAttribute('inert'))
  })

  it('後ろの暗い所を押すと閉じ、開いていた行へフォーカスを戻す', () => {
    setViewportNarrow(true)
    render(<Page />)
    const row = openFromRow()
    fireEvent.click(backdrop()!)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(row).toHaveFocus()
  })

  it('閉じるボタンと Escape でも、開いていた行へフォーカスを戻す', () => {
    setViewportNarrow(true)
    render(<Page />)
    const row = openFromRow()
    fireEvent.click(screen.getByRole('button', { name: 'プレビューを閉じる' }))
    expect(row).toHaveFocus()

    openFromRow()
    fireEvent.keyDown(screen.getByRole('heading', { name: 'samples/config.yaml' }), { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(row).toHaveFocus()
  })

  it('シートの「次のファイル」で移ったときは、フォーカスをボタンに残す', () => {
    setViewportNarrow(true)
    const { rerender } = render(<PreviewDrawer connectionId="c" bucket="b" k="samples/a.txt" onClose={() => {}} fileNavigation={{ onNext: () => {} }} />)
    const next = screen.getByRole('button', { name: '次のファイル' })
    next.focus()
    rerender(<PreviewDrawer connectionId="c" bucket="b" k="samples/b.txt" onClose={() => {}} fileNavigation={{ onNext: () => {} }} />)
    expect(screen.getByRole('button', { name: '次のファイル' })).toHaveFocus()
  })

  it('「全画面で表示」を押すと画面いっぱいに広がり、「全画面を解除」で元の高さへ戻る。フォーカスはボタンに残る', () => {
    setViewportNarrow(true)
    render(<Page />)
    openFromRow()
    const enter = screen.getByRole('button', { name: '全画面で表示' })
    enter.focus()
    fireEvent.click(enter)
    expect(sheet()).toHaveClass('fullscreen')
    const exit = screen.getByRole('button', { name: '全画面を解除' })
    expect(exit).toHaveFocus()

    fireEvent.click(exit)
    expect(sheet()).not.toHaveClass('fullscreen')
  })

  it('広げたまま閉じても、次に開くと元の高さから始まる', () => {
    setViewportNarrow(true)
    render(<Page />)
    openFromRow()
    fireEvent.click(screen.getByRole('button', { name: '全画面で表示' }))
    fireEvent.click(screen.getByRole('button', { name: 'プレビューを閉じる' }))

    openFromRow()
    expect(sheet()).not.toHaveClass('fullscreen')
    expect(screen.getByRole('button', { name: '全画面で表示' })).toBeInTheDocument()
  })

  it('広げたまま「次のファイル」で移っても、広げたままにする', () => {
    setViewportNarrow(true)
    const { rerender } = render(<PreviewDrawer connectionId="c" bucket="b" k="samples/a.txt" onClose={() => {}} fileNavigation={{ onNext: () => {} }} />)
    fireEvent.click(screen.getByRole('button', { name: '全画面で表示' }))
    rerender(<PreviewDrawer connectionId="c" bucket="b" k="samples/b.txt" onClose={() => {}} fileNavigation={{ onNext: () => {} }} />)
    expect(screen.getByRole('dialog', { name: 'samples/b.txt' })).toHaveClass('fullscreen')
  })
})

describe('PreviewDrawer - シートの上に重ねたダイアログの Escape', () => {
  // ブラウザは Escape の keydown をフォーカスのある要素に送ったあと、一番上のダイアログにだけ cancel を送る。
  function pressEscapeInDialog(dialog: HTMLDialogElement) {
    fireEvent.keyDown(dialog.querySelector('button') ?? dialog, { key: 'Escape' })
    fireEvent(dialog, new Event('cancel', { cancelable: true }))
  }

  it('画像を原寸で見るダイアログは、1 回目の Escape でそれだけが閉じ、2 回目でシートが閉じる', async () => {
    const { ImageView } = await import('./ImageView')
    previewBody.render = () => <ImageView src="/image" name="samples/large.png" />
    setViewportNarrow(true)
    render(<Page />)
    openFromRow()
    await userEvent.click(await screen.findByRole('button', { name: 'large.pngを原寸で見る' }))
    const actualSize = screen.getByRole('heading', { name: 'large.png' }).closest('dialog')!

    pressEscapeInDialog(actualSize)
    expect(screen.queryByRole('heading', { name: 'large.png' })).toBeNull()
    expect(sheet()).toBeInTheDocument()

    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('tar の中のファイルを開くダイアログは、1 回目の Escape でそれだけが閉じ、2 回目でシートが閉じる', async () => {
    const { TarEntryModal } = await import('./TarEntryModal')
    function ArchiveWithOpenEntry() {
      const [open, setOpen] = useState(true)
      return open
        ? <TarEntryModal connectionId="c" bucket="b" archiveKey="a.tar" entry={{ name: 'images/x.png', size: 7, type: '' }} onClose={() => setOpen(false)} />
        : <button type="button">images/x.png</button>
    }
    previewBody.render = () => <ArchiveWithOpenEntry />
    setViewportNarrow(true)
    render(<Page />)
    openFromRow()
    const entryDialog = screen.getByRole('heading', { name: 'images/x.png' }).closest('dialog')!

    pressEscapeInDialog(entryDialog)
    expect(screen.queryByRole('heading', { name: 'images/x.png' })).toBeNull()
    expect(sheet()).toBeInTheDocument()

    fireEvent.keyDown(screen.getByRole('button', { name: 'images/x.png' }), { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})

describe('PreviewDrawer - 900px 以上 (一覧の横に並ぶ)', () => {
  it('開いてもフォーカスを動かさず、後ろの幕も inert も出さない', () => {
    setViewportNarrow(false)
    render(<Page />)
    const row = openFromRow()
    expect(row).toHaveFocus()
    expect(backdrop()).toBeNull()
    expect(document.querySelectorAll('[inert]')).toHaveLength(0)
    expect(screen.getByRole('complementary', { name: 'samples/config.yaml' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '全画面で表示' })).toBeNull()
  })
})
