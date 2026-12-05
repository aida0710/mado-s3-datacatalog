import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { ArchiveEntryTable } from './ArchiveEntryTable'

vi.mock('../lib/api/client', () => ({ api: { tarEntryUrl: vi.fn(() => '/api/x') } }))

function setup() {
  const onOpen = vi.fn()
  render(
    <ArchiveEntryTable
      connectionId="c"
      bucket="b"
      archiveKey="a.tar"
      entries={[
        { name: 'first.txt', size: 1, type: 'file' },
        { name: 'dir/', size: 0, type: 'directory' },
        { name: 'second.txt', size: 1, type: 'file' },
      ]}
      onOpen={onOpen}
    />,
  )
  return { onOpen }
}

const rowOf = (name: string) => screen.getByText(name).closest('tr')!

describe('tar の中身の表のキーボード操作', () => {
  it('Tab で止まるのは今の行とその行の「⋯」だけで、「⋯」の名前にはエントリ名が入る', () => {
    setup()
    expect(rowOf('first.txt')).toHaveAttribute('tabindex', '0')
    expect(rowOf('second.txt')).toHaveAttribute('tabindex', '-1')
    expect(screen.getByRole('button', { name: 'first.txtのアクション' })).toHaveAttribute('tabindex', '0')
    expect(screen.getByRole('button', { name: 'second.txtのアクション' })).toHaveAttribute('tabindex', '-1')
  })

  it('↓ でディレクトリの行を通って次のファイルへ移り、Enter で開く (ディレクトリの行では開かない)', () => {
    const { onOpen } = setup()
    rowOf('first.txt').focus()
    fireEvent.keyDown(rowOf('first.txt'), { key: 'ArrowDown' })
    expect(rowOf('dir/')).toHaveFocus()
    fireEvent.keyDown(rowOf('dir/'), { key: 'Enter' })
    expect(onOpen).not.toHaveBeenCalled()
    fireEvent.keyDown(rowOf('dir/'), { key: 'ArrowDown' })
    expect(rowOf('second.txt')).toHaveFocus()
    fireEvent.keyDown(rowOf('second.txt'), { key: 'Enter' })
    expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ name: 'second.txt' }))
  })
})
