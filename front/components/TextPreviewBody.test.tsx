import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { TextPreviewBody } from './TextPreviewBody'
import { setTextToolbarWidth } from '../tests/textToolbarWidth'

vi.mock('@mado/design-system/clipboard', () => ({
  copyText: vi.fn(async () => true),
}))

import { copyText } from '@mado/design-system/clipboard'

afterEach(() => {
  vi.clearAllMocks()
  vi.restoreAllMocks()
  localStorage.clear()
})

describe('TextPreviewBody - 空のファイル', () => {
  it('空のファイルは黒い枠を出さず、空であることを文で示す', () => {
    const { container } = render(<TextPreviewBody name="empty.txt" text="" truncated={false} totalBytes={null} />)
    expect(screen.getByText('空のファイルです（0 B）。')).toBeInTheDocument()
    expect(container.querySelector('pre.code-view')).toBeNull()
    expect(screen.queryByRole('button', { name: '内容をコピー' })).toBeNull()
  })

  it('空のファイルでも、呼び出し側の操作は出す', () => {
    render(<TextPreviewBody name="empty.txt" text="" truncated={false} totalBytes={null} actions={<button type="button">ピン留め</button>} />)
    expect(screen.getByRole('button', { name: 'ピン留め' })).toBeInTheDocument()
  })
})

describe('TextPreviewBody - 先頭だけの表示', () => {
  it('先頭だけを読んだときは本文の上に知らせ、コピーのボタンも表示中の部分だと分かる名前にする', async () => {
    render(<TextPreviewBody name="big.txt" text={'line 1\nline 2'} truncated totalBytes={null} />)
    expect(screen.getByText('先頭64.0 KiBまでを表示しています。')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: '表示中の64.0 KiBをコピー' }))
    expect(copyText).toHaveBeenCalledWith('line 1\nline 2')
  })

  it('全体の大きさが分かるときは、全体のうちどこまでかを示す', () => {
    render(<TextPreviewBody name="big.txt" text="line 1" truncated totalBytes={200 * 1024} />)
    expect(screen.getByText('先頭64.0 KiBまでを表示しています（全体200.0 KiB）。')).toBeInTheDocument()
  })

  it('全部を読めたときは知らせを出さない', () => {
    render(<TextPreviewBody name="small.txt" text={'line 1\n'} truncated={false} totalBytes={null} />)
    expect(screen.queryByText(/先頭.*までを表示しています/)).toBeNull()
    expect(screen.getByText('1行')).toBeInTheDocument()
  })
})

describe('TextPreviewBody - 折り返し', () => {
  it('折り返すを押すと本文を折り返し、同じ拡張子の次のファイルでも折り返したまま開く', async () => {
    const first = render(<TextPreviewBody name="long.json" text='{"values":[1,2,3]}' truncated={false} totalBytes={null} />)
    const button = screen.getByRole('button', { name: '折り返す' })
    expect(button).toHaveAttribute('aria-pressed', 'false')
    await userEvent.click(button)
    expect(button).toHaveAttribute('aria-pressed', 'true')
    expect(first.container.querySelector('pre.code-view')).toHaveAttribute('data-wrap', 'true')
    first.unmount()

    const next = render(<TextPreviewBody name="other.json" text='{"a":1}' truncated={false} totalBytes={null} />)
    expect(next.container.querySelector('pre.code-view')).toHaveAttribute('data-wrap', 'true')
  })
})

describe('TextPreviewBody - Markdown', () => {
  it('Markdown のファイルでは、プレビューに切り替えると見出しや箇条書きとして描く', async () => {
    const { container } = render(<TextPreviewBody name="notes.md" text={'# 見本のメモ\n\n- 元の音声'} truncated={false} totalBytes={null} />)
    expect(container.querySelector('pre.code-view')).not.toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Markdownをプレビュー' }))
    expect(screen.getByRole('heading', { name: '見本のメモ' })).toBeInTheDocument()
    expect(screen.getByRole('listitem')).toHaveTextContent('元の音声')
    expect(container.querySelector('pre.code-view')).toBeNull()
    // 描いた Markdown は折り返して見せるので、折り返しの切り替えは出さない。
    expect(screen.queryByRole('button', { name: '折り返す' })).toBeNull()
  })

  it('表示形式が Markdown でなければ、プレビューの切り替えを出さない', () => {
    render(<TextPreviewBody name="notes.txt" text="plain words only" truncated={false} totalBytes={null} />)
    expect(screen.queryByRole('button', { name: 'Markdownをプレビュー' })).toBeNull()
  })
})

describe('TextPreviewBody - 帯のボタン', () => {
  it('切り替えとコピーはアイコンだけのボタンで、名前をツールチップと読み上げに出す', () => {
    render(<TextPreviewBody name="notes.md" text="# 見本" truncated={false} totalBytes={null} />)
    for (const name of ['Markdownをプレビュー', '折り返す', '内容をコピー']) {
      const button = screen.getByRole('button', { name })
      expect(button).toHaveAttribute('title', name)
      expect(button).toHaveTextContent('')
    }
  })

  it('コピーを押すと、ツールチップが結果 (コピーしました) に替わる', async () => {
    render(<TextPreviewBody name="small.txt" text="line 1" truncated={false} totalBytes={null} />)
    const button = screen.getByRole('button', { name: '内容をコピー' })
    await userEvent.click(button)
    expect(button).toHaveAttribute('title', 'コピーしました')
  })

  it('コピーに失敗したときは、ツールチップで失敗を伝える', async () => {
    vi.mocked(copyText).mockResolvedValueOnce(false)
    render(<TextPreviewBody name="small.txt" text="line 1" truncated={false} totalBytes={null} />)
    const button = screen.getByRole('button', { name: '内容をコピー' })
    await userEvent.click(button)
    expect(button).toHaveAttribute('title', 'コピーできませんでした')
  })
})

describe('TextPreviewBody - 帯の幅', () => {
  it('帯を 1 行に並べきれない幅では詰めた形にし、「表示形式」の文字を読み上げだけに残す (選択欄の名前は変えない)', () => {
    setTextToolbarWidth({ width: 326, naturalWidth: 356 })
    const { container } = render(<TextPreviewBody name="notes.md" text="# 見本" truncated={false} totalBytes={null} />)
    expect(container.querySelector('.text-preview-toolbar')).toHaveClass('compact')
    expect(screen.getByRole('combobox', { name: '表示形式' })).toBeInTheDocument()
    expect(screen.getByText('表示形式')).toHaveClass('sr-only')
  })

  it('並べきれる幅では「表示形式」の文字を見せる', () => {
    setTextToolbarWidth({ width: 392, naturalWidth: 392 })
    const { container } = render(<TextPreviewBody name="notes.md" text="# 見本" truncated={false} totalBytes={null} />)
    expect(container.querySelector('.text-preview-toolbar')).not.toHaveClass('compact')
    expect(screen.getByText('表示形式')).not.toHaveClass('sr-only')
  })
})
