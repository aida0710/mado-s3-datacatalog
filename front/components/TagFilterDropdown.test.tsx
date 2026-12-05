import { useState } from 'react'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { Tag } from '../lib/api/types'
import { TagFilterDropdown } from './TagFilterDropdown'
import { setLocale } from '../i18n/locale'
import { tagFilterOptionNames } from '../tests/tagFilterDropdown'

const TAGS: Tag[] = [
  { id: 't1', name: '処理前', color: '#ff0000' },
  { id: 't2', name: '完了', color: '#00ff00' },
  { id: 't3', name: '要確認', color: '#0000ff' },
]

function renderDropdown({ selected = [] as string[] } = {}) {
  const onToggle = vi.fn()
  const onClear = vi.fn()
  render(<TagFilterDropdown tags={TAGS} selected={new Set(selected)} onToggle={onToggle} onClear={onClear} />)
  return { onToggle, onClear }
}

// 選択を自分で持つ親。選ぶとタグの並びが変わる所を確かめる。後ろの「外のボタン」は、Tab で外へ出る先。
function StatefulDropdown() {
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const toggle = (tagId: string) => setSelected(previous => {
    const next = new Set(previous)
    if (next.has(tagId)) next.delete(tagId)
    else next.add(tagId)
    return next
  })
  return (
    <>
      <TagFilterDropdown tags={TAGS} selected={selected} onToggle={toggle} onClear={() => setSelected(new Set())} />
      <button type="button">外のボタン</button>
    </>
  )
}

const button = () => screen.getByRole('button', { name: /^タグで絞り込み/ })

describe('TagFilterDropdown', () => {
  it('閉じている間は「タグで絞り込み」のボタンだけを出し、選んだ数をボタンに添える', () => {
    renderDropdown({ selected: ['t1', 't3'] })

    expect(button()).toHaveAccessibleName('タグで絞り込み(2)')
    expect(button()).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
  })

  it('何も選んでいなければ、ボタンに数を添えない', () => {
    renderDropdown()
    expect(button()).toHaveAccessibleName('タグで絞り込み')
  })

  it('ボタンを押すと検索欄とタグのチェックボックスを出し、選んだタグを先頭に並べる', async () => {
    const user = userEvent.setup()
    renderDropdown({ selected: ['t3'] })

    await user.click(button())

    const dialog = screen.getByRole('dialog', { name: 'タグで絞り込み' })
    expect(button()).toHaveAttribute('aria-expanded', 'true')
    expect(within(dialog).getByRole('searchbox', { name: 'タグを検索' })).toBeInTheDocument()
    expect(tagFilterOptionNames()).toEqual(['要確認', '処理前', '完了'])
    expect(screen.getByRole('checkbox', { name: '要確認' })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: '処理前' })).not.toBeChecked()
  })

  it('マウスで開いたときは、フォーカスをボタンに残す', async () => {
    const user = userEvent.setup()
    renderDropdown()

    await user.click(button())

    expect(button()).toHaveFocus()
  })

  it('検索欄に打つと、名前に含むタグだけに絞り、一致しなければそう伝える', async () => {
    const user = userEvent.setup()
    renderDropdown()
    await user.click(button())

    await user.type(screen.getByRole('searchbox'), '確認')
    expect(tagFilterOptionNames()).toEqual(['要確認'])

    await user.type(screen.getByRole('searchbox'), 'xyz')
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
    expect(screen.getByText('一致するタグがありません。')).toBeInTheDocument()
  })

  it('閉じて開き直すと、検索欄は空に戻る', async () => {
    const user = userEvent.setup()
    renderDropdown()
    await user.click(button())
    await user.type(screen.getByRole('searchbox'), '確認')

    await user.click(button())
    await user.click(button())

    expect(screen.getByRole('searchbox')).toHaveValue('')
    expect(tagFilterOptionNames()).toHaveLength(3)
  })

  it('チェックボックスを押すと、そのタグで onToggle を呼ぶ', async () => {
    const user = userEvent.setup()
    const { onToggle } = renderDropdown()
    await user.click(button())

    await user.click(screen.getByRole('checkbox', { name: '完了' }))

    expect(onToggle).toHaveBeenCalledWith('t2')
  })

  it('選んでいれば選んだ数とクリアを出し、クリアで onClear を呼んで検索欄へフォーカスを移す', async () => {
    const user = userEvent.setup()
    const { onClear } = renderDropdown({ selected: ['t1', 't2'] })
    await user.click(button())

    expect(screen.getByText('2件を選択中')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'クリア' }))

    expect(onClear).toHaveBeenCalled()
    expect(screen.getByRole('searchbox')).toHaveFocus()
  })

  it('何も選んでいなければ、クリアは押せない', async () => {
    const user = userEvent.setup()
    renderDropdown()
    await user.click(button())

    expect(screen.getByText('0件を選択中')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'クリア' })).toBeDisabled()
  })

  it('キーボードで開くと検索欄へ移り、↓ で一覧へ入って ↑↓ で移り、Escape で閉じてボタンへ戻る', async () => {
    const user = userEvent.setup()
    renderDropdown()
    button().focus()

    await user.keyboard('{Enter}')
    expect(screen.getByRole('searchbox')).toHaveFocus()

    await user.keyboard('{ArrowDown}')
    expect(screen.getByRole('checkbox', { name: '処理前' })).toHaveFocus()
    await user.keyboard('{ArrowDown}')
    expect(screen.getByRole('checkbox', { name: '完了' })).toHaveFocus()
    await user.keyboard('{End}')
    expect(screen.getByRole('checkbox', { name: '要確認' })).toHaveFocus()
    await user.keyboard('{Home}')
    expect(screen.getByRole('checkbox', { name: '処理前' })).toHaveFocus()

    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(button()).toHaveFocus()
  })

  it('ボタンで ↓ を押しても開いて検索欄へ移る', async () => {
    const user = userEvent.setup()
    renderDropdown()
    button().focus()

    await user.keyboard('{ArrowDown}')

    expect(screen.getByRole('searchbox')).toHaveFocus()
  })

  it('一覧は Tab の止まり先を 1 つにし、最後にいたタグへ戻る', async () => {
    const user = userEvent.setup()
    renderDropdown({ selected: ['t1'] })
    button().focus()
    await user.keyboard('{Enter}')

    await user.tab()
    expect(screen.getByRole('checkbox', { name: '処理前' })).toHaveFocus()
    await user.tab()
    expect(screen.getByRole('button', { name: 'クリア' })).toHaveFocus()

    await user.tab({ shift: true })
    await user.keyboard('{ArrowDown}')
    await user.tab()
    await user.tab({ shift: true })
    expect(screen.getByRole('checkbox', { name: '完了' })).toHaveFocus()
  })

  it('Space で選ぶとタグが先頭へ動き、フォーカスはそのチェックボックスに残る', async () => {
    const user = userEvent.setup()
    render(<StatefulDropdown />)
    button().focus()
    await user.keyboard('{Enter}{ArrowDown}{End}')
    expect(screen.getByRole('checkbox', { name: '要確認' })).toHaveFocus()

    await user.keyboard(' ')

    expect(tagFilterOptionNames()).toEqual(['要確認', '処理前', '完了'])
    expect(screen.getByRole('checkbox', { name: '要確認' })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: '要確認' })).toHaveFocus()
    expect(button()).toHaveAccessibleName('タグで絞り込み(1)')
  })

  it('選んだタグを外して下の方へ戻っても、そのチェックボックスが見える所までスクロールする', async () => {
    const scrollIntoView = vi.fn()
    Element.prototype.scrollIntoView = scrollIntoView
    try {
      const user = userEvent.setup()
      render(<StatefulDropdown />)
      button().focus()
      await user.keyboard('{Enter}{ArrowDown}{End} ')
      scrollIntoView.mockClear()

      await user.keyboard(' ')

      expect(tagFilterOptionNames()).toEqual(['処理前', '完了', '要確認'])
      expect(scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' })
      expect(scrollIntoView.mock.contexts[0]).toBe(screen.getByRole('checkbox', { name: '要確認' }))
    } finally {
      delete (Element.prototype as Partial<Element>).scrollIntoView
    }
  })

  it('Tab で中の最後の部品から外へ出ると閉じる', async () => {
    const user = userEvent.setup()
    render(<StatefulDropdown />)
    button().focus()
    await user.keyboard('{Enter}')

    // 検索欄 → 一覧 → (クリアは押せないので飛ばして) 外のボタン
    await user.tab()
    await user.tab()

    expect(screen.getByRole('button', { name: '外のボタン' })).toHaveFocus()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('外側を押すと閉じる', async () => {
    const user = userEvent.setup()
    render(<StatefulDropdown />)
    await user.click(button())

    await user.click(screen.getByRole('button', { name: '外のボタン' }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('英語の画面では、ボタンと選んだ数を英語で出す', async () => {
    setLocale('en')
    const user = userEvent.setup()
    renderDropdown({ selected: ['t1'] })

    await user.click(screen.getByRole('button', { name: /^Filter by tag/ }))

    expect(screen.getByRole('searchbox', { name: 'Search tags' })).toBeInTheDocument()
    expect(screen.getByText('1 selected')).toBeInTheDocument()
  })
})
