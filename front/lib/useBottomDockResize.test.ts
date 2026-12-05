import { describe, expect, it } from 'vitest'
import { BOTTOM_DOCK_MIN_HEIGHT_PX, clampBottomDockHeight } from './useBottomDockResize'

describe('clampBottomDockHeight', () => {
  it('下限 96px より低くはしない', () => {
    expect(clampBottomDockHeight(20, 1000)).toBe(BOTTOM_DOCK_MIN_HEIGHT_PX)
  })

  it('画面の高さの 80% より高くはしない', () => {
    expect(clampBottomDockHeight(900, 1000)).toBe(800)
  })

  it('あいだの高さはそのまま (px は整数にそろえる)', () => {
    expect(clampBottomDockHeight(300.4, 1000)).toBe(300)
  })
})
