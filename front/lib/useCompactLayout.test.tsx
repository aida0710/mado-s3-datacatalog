import { act, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useCompactLayout } from './useCompactLayout'

// 詰めない形に要る幅の見本。詰めない形を描いている間だけ測られる。
const REQUIRED_WIDTH = 500
const measureRequiredWidth = vi.fn(() => REQUIRED_WIDTH)

function Box() {
  const { ref, compact } = useCompactLayout<HTMLDivElement>(measureRequiredWidth)
  return <div ref={ref} data-testid="box">{compact ? 'compact' : 'full'}</div>
}

let boxWidth = 0
let notifyResize: () => void = () => {}

function setUp(initialWidth: number) {
  boxWidth = initialWidth
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => boxWidth)
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback: () => void) { notifyResize = callback }
    observe() {}
    disconnect() {}
  })
  render(<Box />)
}

function resizeTo(width: number) {
  boxWidth = width
  act(() => notifyResize())
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  measureRequiredWidth.mockClear()
})

describe('useCompactLayout', () => {
  it('描く前に幅を測り、要る幅に足りなければ最初から詰める', () => {
    setUp(400)
    expect(screen.getByTestId('box')).toHaveTextContent('compact')
  })

  it('幅を測れない (0) 間は詰めない', () => {
    setUp(0)
    expect(screen.getByTestId('box')).toHaveTextContent('full')
  })

  it('狭くなると詰め、詰める前に測った幅まで広がると戻す', () => {
    setUp(800)
    expect(screen.getByTestId('box')).toHaveTextContent('full')
    resizeTo(450)
    expect(screen.getByTestId('box')).toHaveTextContent('compact')
    resizeTo(499)
    expect(screen.getByTestId('box')).toHaveTextContent('compact')
    resizeTo(500)
    expect(screen.getByTestId('box')).toHaveTextContent('full')
  })

  it('詰めている間は詰めない形を測らない', () => {
    setUp(400)
    measureRequiredWidth.mockClear()
    resizeTo(420)
    expect(measureRequiredWidth).not.toHaveBeenCalled()
  })
})
