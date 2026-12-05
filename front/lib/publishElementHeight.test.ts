import { afterEach, describe, expect, it } from 'vitest'
import { publishElementHeight } from './publishElementHeight'

afterEach(() => {
  document.documentElement.removeAttribute('style')
})

describe('publishElementHeight', () => {
  it('要素の高さを <html> の変数に書き、止めると変数を消す', () => {
    const element = document.createElement('div')
    Object.defineProperty(element, 'offsetHeight', { value: 48 })
    const stop = publishElementHeight(element, '--example-height')
    expect(document.documentElement.style.getPropertyValue('--example-height')).toBe('48px')
    stop()
    expect(document.documentElement.style.getPropertyValue('--example-height')).toBe('')
  })
})
