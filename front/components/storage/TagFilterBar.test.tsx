import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { TagFilterBar } from './TagFilterBar'
import { clickTagInFilter, getTagFilterButton } from '../../tests/tagFilterDropdown'

const TAGS = [
  { id: 't1', name: '重要', color: '#ff0000' },
  { id: 't2', name: '未整理', color: '#00ff00' },
]

describe('TagFilterBar', () => {
  it('tags が空なら何も描画しない', () => {
    const { container } = render(
      <TagFilterBar tags={[]} selected={new Set()} onToggle={() => {}} onClear={() => {}} searchBelowHref="/x" />,
    )
    expect(container).toBeEmptyDOMElement()
  })

  it('帯には絞り込みのボタンと配下のタグ検索へのリンクだけを出し、タグは開くまで並べない', () => {
    render(
      <MemoryRouter><TagFilterBar tags={TAGS} selected={new Set(['t1'])} onToggle={() => {}} onClear={() => {}} searchBelowHref="/x" /></MemoryRouter>,
    )
    expect(getTagFilterButton()).toHaveAccessibleName('タグで絞り込み(1)')
    expect(screen.getByRole('link', { name: '配下全体をタグで探す' })).toHaveAttribute('href', '/x')
    expect(screen.queryByText('重要')).not.toBeInTheDocument()
  })

  it('開いてタグを選ぶと onToggle を呼ぶ', async () => {
    const onToggle = vi.fn()
    render(
      <MemoryRouter><TagFilterBar tags={TAGS} selected={new Set()} onToggle={onToggle} onClear={() => {}} searchBelowHref="/x" /></MemoryRouter>,
    )
    await clickTagInFilter('重要')
    expect(onToggle).toHaveBeenCalledWith('t1')
  })
})
