import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PREVIEW_DRAWER_ID, PREVIEW_HEADING_ID } from '../../lib/previewFocus'
import { EntryTable } from './EntryTable'

function LocationSpy() {
  return <output data-testid="location">{useLocation().pathname}</output>
}

/** 一覧とプレビューが横に並ぶ幅 (900px 以上) か、一覧の下に積まれる幅か。 */
function setViewportStacked(stacked: boolean) {
  vi.spyOn(window, 'matchMedia').mockImplementation(query => ({
    matches: stacked,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  }))
}

afterEach(() => vi.restoreAllMocks())

function setup({ dirs = [], files = [], selectedKey = null }: {
  dirs?: string[]
  files?: string[]
  selectedKey?: string | null
}) {
  const onSelectFile = vi.fn()
  render(
    <MemoryRouter initialEntries={['/storage/c/b/']}>
      <EntryTable
        dirs={dirs}
        files={files.map(key => ({ key, size: 10, lastModified: null }))}
        previewableKeys={files}
        prefix=""
        connectionId="c"
        bucket="b"
        onSelectFile={onSelectFile}
        selectedKey={selectedKey}
      />
      {/* プレビューの見出しの代わり。開いている行で Enter を押すとここへ移る。 */}
      <h2 id={PREVIEW_HEADING_ID} tabIndex={-1}>preview heading</h2>
      <LocationSpy />
    </MemoryRouter>,
  )
  return { onSelectFile }
}

function rowOf(name: string): HTMLElement {
  const row = screen.getByTitle(name).closest('tr')
  if (!row) throw new Error(`row not found: ${name}`)
  return row
}

describe('EntryTable キーボードで行を移る (roving tabindex)', () => {
  it('Tab で止まるのは、今の行とその行のメニューだけ', () => {
    setViewportStacked(false)
    setup({ dirs: ['audio/'], files: ['a.txt', 'b.txt'] })
    const tabbable = [...document.querySelectorAll<HTMLElement>('table a, table button, table [tabindex]')]
      .filter(element => element.tabIndex >= 0)
    expect(tabbable).toEqual([rowOf('audio/'), screen.getByRole('button', { name: 'audio/のアクション' })])
  })

  it('↓ ↑ Home End で行を移り、端では止まる', () => {
    setViewportStacked(false)
    setup({ dirs: ['audio/'], files: ['a.txt', 'b.txt'] })
    rowOf('audio/').focus()
    fireEvent.keyDown(rowOf('audio/'), { key: 'ArrowDown' })
    expect(rowOf('a.txt')).toHaveFocus()
    fireEvent.keyDown(rowOf('a.txt'), { key: 'End' })
    expect(rowOf('b.txt')).toHaveFocus()
    fireEvent.keyDown(rowOf('b.txt'), { key: 'ArrowDown' })
    expect(rowOf('b.txt')).toHaveFocus()
    fireEvent.keyDown(rowOf('b.txt'), { key: 'Home' })
    expect(rowOf('audio/')).toHaveFocus()
    fireEvent.keyDown(rowOf('audio/'), { key: 'ArrowUp' })
    expect(rowOf('audio/')).toHaveFocus()
  })

  it('移った行が Tab の止まり先になり、その行のメニューも Tab で届く', () => {
    setViewportStacked(false)
    setup({ files: ['a.txt', 'b.txt'] })
    rowOf('a.txt').focus()
    fireEvent.keyDown(rowOf('a.txt'), { key: 'ArrowDown' })
    expect(rowOf('b.txt')).toHaveAttribute('tabindex', '0')
    expect(rowOf('a.txt')).toHaveAttribute('tabindex', '-1')
    expect(screen.getByRole('button', { name: 'b.txtのアクション' })).toHaveAttribute('tabindex', '0')
    expect(screen.getByRole('button', { name: 'a.txtのアクション' })).toHaveAttribute('tabindex', '-1')
  })

  it('プレビューを開いた行が、Tab で入る行になる', () => {
    setViewportStacked(false)
    setup({ files: ['a.txt', 'b.txt'], selectedKey: 'b.txt' })
    expect(rowOf('b.txt')).toHaveAttribute('tabindex', '0')
    expect(rowOf('a.txt')).toHaveAttribute('tabindex', '-1')
  })

  it('ディレクトリの行で Enter を押すと、そのディレクトリを開く', () => {
    setViewportStacked(false)
    setup({ dirs: ['audio/'] })
    fireEvent.keyDown(rowOf('audio/'), { key: 'Enter' })
    expect(screen.getByTestId('location').textContent).toBe('/storage/c/b/audio/')
  })

  it('行のメニューのボタンの名前には、どのエントリの操作かが入る', () => {
    setViewportStacked(false)
    setup({ dirs: ['audio/'], files: ['config.yaml'] })
    expect(screen.getByRole('button', { name: 'audio/のアクション' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'config.yamlのアクション' })).toBeInTheDocument()
  })
})

describe('EntryTable プレビューを開いている間のキーボード', () => {
  it('↓ ↑ で移った先のファイルを、履歴を積まずに開く', () => {
    setViewportStacked(false)
    const { onSelectFile } = setup({ files: ['a.txt', 'b.txt'], selectedKey: 'a.txt' })
    fireEvent.keyDown(rowOf('a.txt'), { key: 'ArrowDown' })
    expect(onSelectFile).toHaveBeenLastCalledWith('b.txt', { replace: true })
    fireEvent.keyDown(rowOf('b.txt'), { key: 'ArrowUp' })
    expect(onSelectFile).toHaveBeenLastCalledWith('a.txt', { replace: true })
  })

  it('ディレクトリの行へ移ったときは、開いているファイルのままにする', () => {
    setViewportStacked(false)
    const { onSelectFile } = setup({ dirs: ['audio/'], files: ['a.txt'], selectedKey: 'a.txt' })
    fireEvent.keyDown(rowOf('a.txt'), { key: 'ArrowUp' })
    expect(rowOf('audio/')).toHaveFocus()
    expect(onSelectFile).not.toHaveBeenCalled()
  })

  it('プレビューを閉じているときは、↓ で行を移るだけで開かない', () => {
    setViewportStacked(false)
    const { onSelectFile } = setup({ files: ['a.txt', 'b.txt'] })
    fireEvent.keyDown(rowOf('a.txt'), { key: 'ArrowDown' })
    expect(rowOf('b.txt')).toHaveFocus()
    expect(onSelectFile).not.toHaveBeenCalled()
  })

  it('900px 未満 (プレビューが一覧の下に積まれる) では、↓ で行を移ってもプレビューを追わない', () => {
    setViewportStacked(true)
    const { onSelectFile } = setup({ files: ['a.txt', 'b.txt'], selectedKey: 'a.txt' })
    fireEvent.keyDown(rowOf('a.txt'), { key: 'ArrowDown' })
    expect(rowOf('b.txt')).toHaveFocus()
    expect(onSelectFile).not.toHaveBeenCalled()
  })

  it('開いている行でもう一度 Enter を押すと、プレビューの見出しへ移る', () => {
    setViewportStacked(false)
    const { onSelectFile } = setup({ files: ['a.txt'], selectedKey: 'a.txt' })
    rowOf('a.txt').focus()
    fireEvent.keyDown(rowOf('a.txt'), { key: 'Enter' })
    expect(screen.getByRole('heading', { name: 'preview heading' })).toHaveFocus()
    expect(onSelectFile).not.toHaveBeenCalled()
  })

  it('表は、開いている間 aria-controls でプレビューのドロワーを指す', () => {
    setViewportStacked(false)
    setup({ files: ['a.txt'], selectedKey: 'a.txt' })
    expect(screen.getByRole('table')).toHaveAttribute('aria-controls', PREVIEW_DRAWER_ID)
  })

  it('閉じているときは、表は何も指さない (無いドロワーを指さない)', () => {
    setViewportStacked(false)
    setup({ files: ['a.txt'] })
    expect(screen.getByRole('table')).not.toHaveAttribute('aria-controls')
  })
})
