import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { PreviewDrawer } from './PreviewDrawer'

vi.mock('./PreviewText', () => ({ PreviewText: () => <div>text-preview</div> }))

describe('PreviewDrawer - 前後のファイルへ移るボタン', () => {
  it('一覧の隣のファイルへ移るボタンを出し、端の側は押せなくする', () => {
    const onNext = vi.fn()
    render(<PreviewDrawer connectionId="c" bucket="b" k="a.txt" onClose={() => {}} fileNavigation={{ onNext }} />)

    expect(screen.getByRole('button', { name: '前のファイル' })).toHaveAttribute('aria-disabled', 'true')
    fireEvent.click(screen.getByRole('button', { name: '次のファイル' }))
    expect(onNext).toHaveBeenCalledOnce()
  })

  it('最後のファイルに着いて「次のファイル」が押せなくなっても、ボタンにフォーカスが残る', () => {
    const { rerender } = render(<PreviewDrawer connectionId="c" bucket="b" k="a.txt" onClose={() => {}} fileNavigation={{ onNext: () => {} }} />)
    const next = screen.getByRole('button', { name: '次のファイル' })
    next.focus()
    rerender(<PreviewDrawer connectionId="c" bucket="b" k="b.txt" onClose={() => {}} fileNavigation={{ onPrevious: () => {} }} />)
    expect(next).toHaveFocus()
    expect(next).toHaveAttribute('aria-disabled', 'true')
  })

  it('開いているファイルが一覧に無いとき (渡されないとき) は、ボタンを出さない', () => {
    render(<PreviewDrawer connectionId="c" bucket="b" k="a.txt" onClose={() => {}} />)
    expect(screen.queryByRole('button', { name: '前のファイル' })).toBeNull()
    expect(screen.queryByRole('button', { name: '次のファイル' })).toBeNull()
  })
})
