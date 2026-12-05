import { render, screen } from '@testing-library/react'
import { useRef } from 'react'
import { describe, expect, it } from 'vitest'
import { useInertOutside } from './useInertOutside'

function Page({ active }: { active: boolean }) {
  const containerRef = useRef<HTMLDivElement>(null)
  useInertOutside(containerRef, active)
  return (
    <div>
      <p>外の文</p>
      <p inert>元から inert の文</p>
      <section>
        <p>隣の文</p>
        <div ref={containerRef}><button type="button">中のボタン</button></div>
      </section>
    </div>
  )
}

describe('useInertOutside', () => {
  it('祖先それぞれのほかの子に inert を付け、中と祖先には付けない', () => {
    render(<Page active />)
    expect(screen.getByText('外の文')).toHaveAttribute('inert')
    expect(screen.getByText('隣の文')).toHaveAttribute('inert')
    expect(screen.getByRole('button', { name: '中のボタン' }).closest('[inert]')).toBeNull()
  })

  it('外すときは自分が付けたものだけを外し、元から inert の要素はそのままにする', () => {
    const { rerender } = render(<Page active />)
    rerender(<Page active={false} />)
    expect(screen.getByText('外の文')).not.toHaveAttribute('inert')
    expect(screen.getByText('隣の文')).not.toHaveAttribute('inert')
    expect(screen.getByText('元から inert の文')).toHaveAttribute('inert')
  })
})
