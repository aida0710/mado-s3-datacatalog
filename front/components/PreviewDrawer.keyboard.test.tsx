import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PREVIEW_DRAWER_ID } from '../lib/previewFocus'
import { ActionMenu } from './ActionMenu'
import { PreviewDrawer } from './PreviewDrawer'

// 本文は関心外。閉じ方とフォーカスの戻り先だけを見る。本文には、Escape を自分で使う部品
// (入力欄と、tar の中身のようなダイアログ) だけを置く。
vi.mock('./PreviewText', () => ({
  PreviewText: () => (
    <>
      <input aria-label="本文の中の入力欄" />
      <dialog open><button type="button">ダイアログの中のボタン</button></dialog>
    </>
  ),
}))
vi.mock('@mado/design-system/clipboard', () => ({ copyText: vi.fn(async () => true) }))

/** 一覧とプレビューが横に並ぶ幅 (900px 以上)。 */
function setViewportSideBySide() {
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

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn()
  setViewportSideBySide()
})

afterEach(() => vi.restoreAllMocks())

/** 一覧の表 (EntryTable と同じく aria-controls でドロワーを指す) と、開いているファイルのドロワー。 */
function ListAndDrawer({ onClose }: { onClose: () => void }) {
  return (
    <>
      <button type="button">上部バーのボタン</button>
      <table aria-controls={PREVIEW_DRAWER_ID}>
        <tbody>
          <tr tabIndex={-1} data-testid="other-row"><td>a.txt</td></tr>
          <tr tabIndex={0} aria-current="true" data-testid="opened-row">
            <td>config.yaml</td>
            <td><ActionMenu items={[{ kind: 'copy', label: 'S3 URLをコピー', value: 's3://b/config.yaml' }]} /></td>
          </tr>
        </tbody>
      </table>
      <PreviewDrawer connectionId="c" bucket="b" k="samples/config.yaml" onClose={onClose} />
    </>
  )
}

describe('PreviewDrawer - Escape と閉じるボタン (900px 以上)', () => {
  it('ドロワーの中で Escape を押すと閉じ、開いた行へフォーカスを戻す', () => {
    const onClose = vi.fn()
    render(<ListAndDrawer onClose={onClose} />)
    const closeButton = screen.getByRole('button', { name: 'プレビューを閉じる' })
    closeButton.focus()
    fireEvent.keyDown(closeButton, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledOnce()
    expect(screen.getByTestId('opened-row')).toHaveFocus()
  })

  it('一覧の行で Escape を押すと閉じ、フォーカスはその行のままにする', () => {
    const onClose = vi.fn()
    render(<ListAndDrawer onClose={onClose} />)
    const otherRow = screen.getByTestId('other-row')
    otherRow.focus()
    fireEvent.keyDown(otherRow, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledOnce()
    expect(otherRow).toHaveFocus()
  })

  it('どこにもフォーカスが無いときの Escape でも閉じる', () => {
    const onClose = vi.fn()
    render(<ListAndDrawer onClose={onClose} />)
    fireEvent.keyDown(document.body, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledOnce()
  })

  it('閉じるボタンで閉じても、開いた行へフォーカスを戻す', () => {
    const onClose = vi.fn()
    render(<ListAndDrawer onClose={onClose} />)
    fireEvent.click(screen.getByRole('button', { name: 'プレビューを閉じる' }))
    expect(onClose).toHaveBeenCalledOnce()
    expect(screen.getByTestId('opened-row')).toHaveFocus()
  })

  it('一覧とドロワーの外 (上部バーなど) で押した Escape では閉じない', () => {
    const onClose = vi.fn()
    render(<ListAndDrawer onClose={onClose} />)
    const topBarButton = screen.getByRole('button', { name: '上部バーのボタン' })
    topBarButton.focus()
    fireEvent.keyDown(topBarButton, { key: 'Escape' })
    expect(onClose).not.toHaveBeenCalled()
  })

  it('入力欄の Escape (入力の取り消し) では閉じない', () => {
    const onClose = vi.fn()
    render(<ListAndDrawer onClose={onClose} />)
    const input = screen.getByRole('textbox', { name: '本文の中の入力欄' })
    input.focus()
    fireEvent.keyDown(input, { key: 'Escape' })
    expect(onClose).not.toHaveBeenCalled()
  })

  it('ドロワーの中で開いたダイアログの Escape では閉じない (ダイアログだけが閉じる)', () => {
    const onClose = vi.fn()
    render(<ListAndDrawer onClose={onClose} />)
    const buttonInDialog = screen.getByRole('button', { name: 'ダイアログの中のボタン' })
    buttonInDialog.focus()
    fireEvent.keyDown(buttonInDialog, { key: 'Escape' })
    expect(onClose).not.toHaveBeenCalled()
  })

  it('行のメニューを開いているときの Escape は、メニューだけを閉じる', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    render(<ListAndDrawer onClose={onClose} />)
    screen.getByRole('button', { name: '操作' }).focus()
    await user.keyboard('{Enter}')
    expect(screen.getByRole('menu')).toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(onClose).not.toHaveBeenCalled()
  })

  it('ドロワーは見出し (開いているファイルのパス) を名前に持つ', () => {
    render(<ListAndDrawer onClose={() => {}} />)
    expect(screen.getByRole('complementary', { name: 'samples/config.yaml' })).toHaveAttribute('id', PREVIEW_DRAWER_ID)
  })
})
