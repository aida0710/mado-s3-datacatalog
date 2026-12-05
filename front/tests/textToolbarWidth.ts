import { vi } from 'vitest'

/**
 * テキストの帯 (TextPreviewBody) の幅を決める。jsdom は幅を計算しないので、帯の幅 (clientWidth) と、
 * 詰めずに並べたときの幅 (scrollWidth) の測った値を差し替える。後始末は vi.restoreAllMocks() で行う。
 */
export function setTextToolbarWidth({ width, naturalWidth }: { width: number; naturalWidth: number }): void {
  const isToolbar = (element: HTMLElement) => element.classList.contains('text-preview-toolbar')
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (this: HTMLElement) {
    return isToolbar(this) ? width : 0
  })
  vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockImplementation(function (this: HTMLElement) {
    return isToolbar(this) ? naturalWidth : 0
  })
}
