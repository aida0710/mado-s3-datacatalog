import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PinnedPreviewsProvider, usePinnedPreviews } from './pinnedPreviews'
import { PlayerDeckProvider } from './playerDeck'
import { useBottomDockVisible } from './useBottomDockVisible'
import { UNDO_WINDOW_MS } from './useUndoableClear'

afterEach(() => vi.useRealTimers())

function DockProbe() {
  const visible = useBottomDockVisible()
  const { addPin, clearPins } = usePinnedPreviews()
  return (
    <>
      <output aria-label="dock">{visible ? 'visible' : 'hidden'}</output>
      <button type="button" onClick={() => addPin({ connectionId: 'c', bucket: 'example-bucket', key: 'notes.md' })}>pin</button>
      <button type="button" onClick={clearPins}>unpin all</button>
    </>
  )
}

function renderProbe() {
  render(<PlayerDeckProvider><PinnedPreviewsProvider><DockProbe /></PinnedPreviewsProvider></PlayerDeckProvider>)
  return () => screen.getByRole('status', { name: 'dock' }).textContent
}

describe('useBottomDockVisible', () => {
  it('ピンを全部外したあとも、「元に戻す」を出している間はドックが出ているとし、戻せなくなったら出ていないとする', () => {
    vi.useFakeTimers()
    const dock = renderProbe()
    expect(dock()).toBe('hidden')

    fireEvent.click(screen.getByRole('button', { name: 'pin' }))
    expect(dock()).toBe('visible')

    fireEvent.click(screen.getByRole('button', { name: 'unpin all' }))
    expect(dock()).toBe('visible')

    act(() => { vi.advanceTimersByTime(UNDO_WINDOW_MS) })
    expect(dock()).toBe('hidden')
  })
})
