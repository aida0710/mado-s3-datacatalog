import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Pager, TopPager } from './Pager'

function setPhoneWidth(phone: boolean) {
  vi.spyOn(window, 'matchMedia').mockImplementation(query => ({
    matches: phone,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  }))
}

afterEach(() => vi.restoreAllMocks())

/** 13 ページまで進んでから 7 ページ目へ戻った状態。 */
function renderSeventhOfThirteen() {
  const history = Array.from({ length: 13 }, (_unused, index) => (index === 0 ? undefined : `cursor-${index}`))
  return render(
    <Pager
      pageIdx={6}
      history={history}
      hasNext
      cursorStuck={false}
      loading={false}
      firstEntryNumber={601}
      pageEntryCount={100}
      shownEntryCount={100}
      onPrev={() => {}}
      onNext={() => {}}
      onGoto={() => {}}
    />,
  )
}

function pageButtonLabels(): string[] {
  const navigation = within(screen.getByRole('navigation', { name: 'ページ送り' }))
  return navigation.getAllByRole('button').map(button => button.textContent ?? '').filter(label => label !== '')
}

describe('Pager - ページ番号', () => {
  it('訪問したページが多いと、先頭・今のページの前後・最後だけを出し、あいだを … にする', () => {
    setPhoneWidth(false)
    const { container } = renderSeventhOfThirteen()
    expect(pageButtonLabels()).toEqual(['1', '6', '7', '8', '13'])
    expect(container.querySelectorAll('.storage-pager-gap')).toHaveLength(2)
    expect(screen.getByRole('button', { name: '7' })).toHaveAttribute('aria-current', 'page')
  })

  it('640px 未満では、今のページの前後も省く', () => {
    setPhoneWidth(true)
    renderSeventhOfThirteen()
    expect(pageButtonLabels()).toEqual(['1', '7', '13'])
  })
})

describe('Pager - 押せない間のフォーカス', () => {
  function renderPager({ loading, onNext = () => {}, onGoto = () => {} }: { loading: boolean; onNext?: () => void; onGoto?: (idx: number) => void }) {
    return (
      <Pager
        pageIdx={1}
        history={[undefined, 'cursor-1', 'cursor-2']}
        hasNext
        cursorStuck={false}
        loading={loading}
        firstEntryNumber={101}
        pageEntryCount={100}
        shownEntryCount={100}
        onPrev={() => {}}
        onNext={onNext}
        onGoto={onGoto}
      />
    )
  }

  it('次のページへを押して読み込みが始まっても、ボタンにフォーカスが残り、読み込み中に押しても何もしない', async () => {
    const user = userEvent.setup()
    const onNext = vi.fn()
    const { rerender } = render(renderPager({ loading: false, onNext }))
    const next = screen.getByRole('button', { name: '次のページへ' })
    await user.click(next)
    expect(onNext).toHaveBeenCalledTimes(1)

    rerender(renderPager({ loading: true, onNext }))
    expect(next).toHaveFocus()
    expect(next).not.toBeDisabled()
    expect(next).toHaveAttribute('aria-disabled', 'true')
    await user.keyboard('{Enter}')
    expect(onNext).toHaveBeenCalledTimes(1)

    rerender(renderPager({ loading: false, onNext }))
    await user.keyboard('{Enter}')
    expect(onNext).toHaveBeenCalledTimes(2)
  })

  it('番号を押して今のページになっても、そのボタンにフォーカスが残り、押しても何もしない', async () => {
    const user = userEvent.setup()
    const onGoto = vi.fn()
    render(renderPager({ loading: false, onGoto }))
    const current = screen.getByRole('button', { name: '2' })
    current.focus()
    await user.keyboard('{Enter}')
    expect(current).toHaveFocus()
    expect(current).toHaveAttribute('aria-disabled', 'true')
    expect(onGoto).not.toHaveBeenCalled()
  })

  it('表の上のページャでも、1 ページ目の前のページへは押せないがフォーカスできる', async () => {
    const user = userEvent.setup()
    const onPrev = vi.fn()
    render(<TopPager pageIdx={0} hasNext loading={false} firstEntryNumber={1} pageEntryCount={100} onPrev={onPrev} onNext={() => {}} />)
    const previous = screen.getByRole('button', { name: '前のページへ' })
    await user.click(previous)
    expect(previous).toHaveFocus()
    expect(onPrev).not.toHaveBeenCalled()
  })
})
