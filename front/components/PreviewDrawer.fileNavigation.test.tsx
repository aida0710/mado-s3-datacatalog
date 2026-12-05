import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { PreviewDrawer } from './PreviewDrawer'

vi.mock('./PreviewText', () => ({ PreviewText: () => <div>text-preview</div> }))

describe('PreviewDrawer - 前後のファイルへ移るボタン', () => {
  it('一覧の隣のファイルへ移るボタンを出し、端の側は押せなくする', () => {
    const onNext = vi.fn()
    render(<PreviewDrawer connectionId="c" bucket="b" k="a.txt" onClose={() => {}} fileNavigation={{ onNext }} />)

    expect(screen.getByRole('button', { name: '前のファイル' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: '次のファイル' }))
    expect(onNext).toHaveBeenCalledOnce()
  })

  it('開いているファイルが一覧に無いとき (渡されないとき) は、ボタンを出さない', () => {
    render(<PreviewDrawer connectionId="c" bucket="b" k="a.txt" onClose={() => {}} />)
    expect(screen.queryByRole('button', { name: '前のファイル' })).toBeNull()
    expect(screen.queryByRole('button', { name: '次のファイル' })).toBeNull()
  })
})
