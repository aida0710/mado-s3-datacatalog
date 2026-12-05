import { narrowerThan } from '@mado/design-system/layout'
import { useMediaQuery } from '@mado/design-system/react'

/**
 * 640px 未満 (スマホ) なら true。上の帯のロゴを短い形にするのに使う。
 * CSS の display:none で出し分けると jsdom + Testing Library では隠した側の文字も見つかって
 * 紛らわしいので、幅を購読してどちらか一方だけを描く。サーバー描画では広い画面の形にする。
 */
export function useIsCompact(): boolean {
  return useMediaQuery(narrowerThan('sm'))
}
