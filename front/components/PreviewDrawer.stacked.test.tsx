import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PreviewDrawer } from './PreviewDrawer'

// 本文は関心外。帯と、開いたときのスクロールとフォーカスだけを見る。
vi.mock('./PreviewText', () => ({ PreviewText: () => <p>text body</p> }))

function setViewportStacked(stacked: boolean) {
  vi.spyOn(window, 'matchMedia').mockImplementation(query => ({
    matches: stacked,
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
})

afterEach(() => {
  vi.restoreAllMocks()
})

function ListAndDrawer({ k, onClose = () => {} }: { k: string | null; onClose?: () => void }) {
  return (
    <>
      <button type="button">config.yaml の行</button>
      <PreviewDrawer connectionId="c" bucket="b" k={k} onClose={onClose} fileNavigation={{ onNext: () => {} }} />
    </>
  )
}

describe('PreviewDrawer - 900px 未満 (一覧の下に積まれる)', () => {
  it('開くとプレビューまで送り、見出しにフォーカスを移す', () => {
    setViewportStacked(true)
    const { rerender } = render(<ListAndDrawer k={null} />)
    screen.getByText('config.yaml の行').focus()
    rerender(<ListAndDrawer k="samples/config.yaml" />)

    const heading = screen.getByRole('heading', { name: 'samples/config.yaml' })
    expect(heading.closest('.drawer')!.scrollIntoView).toHaveBeenCalledWith({ block: 'start' })
    expect(heading).toHaveFocus()
  })

  it('「一覧へ戻る」はプレビューを閉じて、押した行へ戻り、フォーカスも戻す (同じ行をもう一度押せば開き直せる)', () => {
    setViewportStacked(true)
    const onClose = vi.fn()
    const { rerender } = render(<ListAndDrawer k={null} onClose={onClose} />)
    const row = screen.getByText('config.yaml の行')
    row.focus()
    rerender(<ListAndDrawer k="samples/config.yaml" onClose={onClose} />)

    fireEvent.click(screen.getByRole('button', { name: '一覧へ戻る' }))
    expect(onClose).toHaveBeenCalled()
    expect(row).toHaveFocus()
    expect(row.scrollIntoView).toHaveBeenCalledWith({ block: 'center' })
  })

  it('閉じるボタンでも、押した行へ戻る', () => {
    setViewportStacked(true)
    const onClose = vi.fn()
    const { rerender } = render(<ListAndDrawer k={null} onClose={onClose} />)
    const row = screen.getByText('config.yaml の行')
    row.focus()
    rerender(<ListAndDrawer k="samples/config.yaml" onClose={onClose} />)

    fireEvent.click(screen.getByRole('button', { name: 'プレビューを閉じる' }))
    expect(onClose).toHaveBeenCalled()
    expect(row).toHaveFocus()
  })

  it('ドロワーの「次のファイル」で移ったときは、フォーカスをボタンに残し、戻る先の行も変えない', () => {
    setViewportStacked(true)
    const onClose = vi.fn()
    const row = () => screen.getByText('config.yaml の行')
    const { rerender } = render(<ListAndDrawer k={null} onClose={onClose} />)
    row().focus()
    rerender(<ListAndDrawer k="samples/a.txt" onClose={onClose} />)
    const next = screen.getByRole('button', { name: '次のファイル' })
    next.focus()
    rerender(<ListAndDrawer k="samples/b.txt" onClose={onClose} />)
    expect(screen.getByRole('button', { name: '次のファイル' })).toHaveFocus()

    fireEvent.click(screen.getByRole('button', { name: '一覧へ戻る' }))
    expect(row()).toHaveFocus()
  })

  it('URL から直接開いたとき (戻る行が無い) は、一覧の先頭へ戻る', () => {
    setViewportStacked(true)
    render(<ListAndDrawer k="samples/config.yaml" />)
    fireEvent.click(screen.getByRole('button', { name: '一覧へ戻る' }))
    expect(window.scrollTo).toHaveBeenCalledWith({ top: 0 })
  })
})

describe('PreviewDrawer - 900px 以上 (一覧の横に並ぶ)', () => {
  it('開いてもスクロールもフォーカスの移動もせず、「一覧へ戻る」も出さない', () => {
    setViewportStacked(false)
    const { rerender } = render(<ListAndDrawer k={null} />)
    const row = screen.getByText('config.yaml の行')
    row.focus()
    rerender(<ListAndDrawer k="samples/config.yaml" />)
    expect(row).toHaveFocus()
    expect(Element.prototype.scrollIntoView).not.toHaveBeenCalled()
    expect(screen.queryByRole('button', { name: '一覧へ戻る' })).not.toBeInTheDocument()
  })
})
