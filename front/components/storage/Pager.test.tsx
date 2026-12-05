import { render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Pager } from './Pager'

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
