import { render, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Waveform } from './Waveform'

afterEach(() => {
  delete document.documentElement.dataset.theme
})

beforeEach(() => {
  const ctx = {
    clearRect: vi.fn(), fillRect: vi.fn(), scale: vi.fn(),
    setTransform: vi.fn(), fillStyle: '',
  }
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext')
    .mockReturnValue(ctx as unknown as CanvasRenderingContext2D)
})

describe('Waveform', () => {
  it('描くだけの canvas で、操作の対象にはならない (シークは外側の SeekSurface が受ける)', () => {
    const { container } = render(<Waveform peaks={[[-1, 1], [-0.5, 0.5]]} progress={0.5} />)
    const canvas = container.querySelector('canvas')!
    expect(canvas).toHaveAttribute('aria-hidden', 'true')
    expect(canvas).not.toHaveAttribute('role')
    expect(canvas).not.toHaveAttribute('tabindex')
  })

  it('再生位置の線は描かない (波形とスペクトログラムにまたがる線を SeekSurface が 1 本だけ引く)', () => {
    const fillRect = vi.fn()
    const ctx = { clearRect: vi.fn(), fillRect, scale: vi.fn(), setTransform: vi.fn(), fillStyle: '' }
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as unknown as CanvasRenderingContext2D)
    vi.spyOn(HTMLCanvasElement.prototype, 'clientWidth', 'get').mockReturnValue(200)

    render(<Waveform peaks={[[-1, 1]]} progress={0.5} height={64} />)

    // 中心線 (高さ 1) とピークの棒だけで、全高 (64) の縦線は無い。
    expect(fillRect.mock.calls.some(([, , width, height]) => width === 1 && height === 64)).toBe(false)
  })

  it('durationRatio<1 でピークが左寄せ (幅が縮む) に描画される', () => {
    const fillRect = vi.fn()
    const ctx = {
      clearRect: vi.fn(), fillRect, scale: vi.fn(), setTransform: vi.fn(), fillStyle: '',
    }
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext')
      .mockReturnValue(ctx as unknown as CanvasRenderingContext2D)
    // clientWidth を 200 に固定
    vi.spyOn(HTMLCanvasElement.prototype, 'clientWidth', 'get').mockReturnValue(200)

    render(<Waveform peaks={[[-1, 1], [-1, 1]]} progress={0} durationRatio={0.5} />)

    // ピークの塗り (bar) の x はすべて幅の左半分 (0〜100) に収まる。
    const barCalls = fillRect.mock.calls
    const maxX = Math.max(...barCalls.map(c => c[0] as number))
    expect(maxX).toBeLessThan(100)
  })

  it('テーマを切り替えると描き直す (canvas は CSS の変数の切り替えに追従しないため)', async () => {
    const clearRect = vi.fn()
    const ctx = {
      clearRect, fillRect: vi.fn(), scale: vi.fn(), setTransform: vi.fn(), fillStyle: '',
    }
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext')
      .mockReturnValue(ctx as unknown as CanvasRenderingContext2D)

    render(<Waveform peaks={[[-1, 1]]} progress={0.5} />)
    const drawn = clearRect.mock.calls.length
    expect(drawn).toBeGreaterThan(0)

    document.documentElement.dataset.theme = 'dark'
    await waitFor(() => expect(clearRect.mock.calls.length).toBeGreaterThan(drawn))
  })
})
