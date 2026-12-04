import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { SeekSurface } from './SeekSurface'

function renderSurface(props: { progress?: number; durationSec?: number | null; onSeek?: (ratio: number) => void } = {}) {
  render(
    <SeekSurface
      progress={props.progress ?? 0}
      durationSec={props.durationSec === undefined ? 20 : props.durationSec}
      onSeek={props.onSeek}
      label="再生位置"
    >
      <div>wave</div>
      <div>spectrogram</div>
    </SeekSurface>,
  )
  return screen.queryByRole('slider', { name: '再生位置' })
}

const rect = { left: 0, width: 200, top: 0, height: 200, right: 200, bottom: 200, x: 0, y: 0, toJSON: () => ({}) } as DOMRect

describe('SeekSurface', () => {
  it('面のどこを押しても、その横位置の比率でシークする (スペクトログラムの上でも)', () => {
    const onSeek = vi.fn()
    const surface = renderSurface({ onSeek })!
    vi.spyOn(surface, 'getBoundingClientRect').mockReturnValue(rect)
    fireEvent.pointerDown(screen.getByText('spectrogram'), { clientX: 50, button: 0, pointerId: 1 })
    expect(onSeek).toHaveBeenLastCalledWith(0.25)
  })

  it('押したまま引くと位置を追い、離したら追わない', () => {
    const onSeek = vi.fn()
    const surface = renderSurface({ onSeek })!
    vi.spyOn(surface, 'getBoundingClientRect').mockReturnValue(rect)
    fireEvent.pointerDown(surface, { clientX: 20, button: 0, pointerId: 1 })
    fireEvent.pointerMove(surface, { clientX: 100, pointerId: 1 })
    expect(onSeek).toHaveBeenLastCalledWith(0.5)
    fireEvent.pointerUp(surface, { clientX: 100, pointerId: 1 })
    fireEvent.pointerMove(surface, { clientX: 180, pointerId: 1 })
    expect(onSeek).toHaveBeenLastCalledWith(0.5)
  })

  it('指で触れただけでは動かさず、そのまま縦にスクロールした (pointercancel) ときも動かさない', () => {
    const onSeek = vi.fn()
    const surface = renderSurface({ onSeek })!
    vi.spyOn(surface, 'getBoundingClientRect').mockReturnValue(rect)
    fireEvent.pointerDown(surface, { clientX: 50, button: 0, pointerId: 2, pointerType: 'touch' })
    fireEvent.pointerCancel(surface, { pointerId: 2, pointerType: 'touch' })
    expect(onSeek).not.toHaveBeenCalled()
  })

  it('指を縦に動かした (ページのスクロール) ときは、離しても動かさない', () => {
    const onSeek = vi.fn()
    const surface = renderSurface({ onSeek })!
    vi.spyOn(surface, 'getBoundingClientRect').mockReturnValue(rect)
    fireEvent.pointerDown(surface, { clientX: 50, clientY: 100, button: 0, pointerId: 2, pointerType: 'touch' })
    fireEvent.pointerMove(surface, { clientX: 52, clientY: 60, pointerId: 2, pointerType: 'touch' })
    fireEvent.pointerUp(surface, { clientX: 52, clientY: 60, pointerId: 2, pointerType: 'touch' })
    expect(onSeek).not.toHaveBeenCalled()
  })

  it('指を横に引くと、その位置を追う', () => {
    const onSeek = vi.fn()
    const surface = renderSurface({ onSeek })!
    vi.spyOn(surface, 'getBoundingClientRect').mockReturnValue(rect)
    fireEvent.pointerDown(surface, { clientX: 50, clientY: 100, button: 0, pointerId: 2, pointerType: 'touch' })
    fireEvent.pointerMove(surface, { clientX: 100, clientY: 102, pointerId: 2, pointerType: 'touch' })
    expect(onSeek).toHaveBeenLastCalledWith(0.5)
  })

  it('指で軽く叩いたら、離した位置へ動かす', () => {
    const onSeek = vi.fn()
    const surface = renderSurface({ onSeek })!
    vi.spyOn(surface, 'getBoundingClientRect').mockReturnValue(rect)
    fireEvent.pointerDown(surface, { clientX: 50, button: 0, pointerId: 2, pointerType: 'touch' })
    expect(onSeek).not.toHaveBeenCalled()
    fireEvent.pointerUp(surface, { clientX: 50, pointerId: 2, pointerType: 'touch' })
    expect(onSeek).toHaveBeenLastCalledWith(0.25)
  })

  it('← → で 5 秒、Home / End で先頭と末尾へ動く', () => {
    const onSeek = vi.fn()
    const surface = renderSurface({ onSeek, progress: 0.5, durationSec: 20 })!
    fireEvent.keyDown(surface, { key: 'ArrowRight' })
    expect(onSeek).toHaveBeenLastCalledWith(0.75)
    fireEvent.keyDown(surface, { key: 'ArrowLeft' })
    expect(onSeek).toHaveBeenLastCalledWith(0.25)
    fireEvent.keyDown(surface, { key: 'Home' })
    expect(onSeek).toHaveBeenLastCalledWith(0)
    fireEvent.keyDown(surface, { key: 'End' })
    expect(onSeek).toHaveBeenLastCalledWith(1)
  })

  it('読み上げには今の時刻と長さを渡す', () => {
    const surface = renderSurface({ onSeek: vi.fn(), progress: 0.5, durationSec: 20 })!
    expect(surface).toHaveAttribute('aria-valuetext', '0:10 / 0:20')
  })

  it('シークできないときは操作の対象にしない', () => {
    expect(renderSurface({ onSeek: undefined })).toBeNull()
  })
})
