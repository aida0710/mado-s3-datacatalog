import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { api } from '../../lib/api/client'
import { EntryTable } from './EntryTable'
import { SignedInAs } from '../../tests/SignedInAs'

const ALL_TAGS = [{ id: 't1', name: '重要', color: '#ff0000' }]

describe('EntryTable タグ', () => {
  it('割り当て済みタグがファイル行にバッジ表示される', () => {
    render(
      <MemoryRouter>
        <EntryTable
          dirs={[]}
          files={[{ key: 'notes.txt', size: 10, lastModified: null }]}
          previewableKeys={['notes.txt']}
          prefix="" connectionId="c" bucket="b"
          allTags={ALL_TAGS}
          tagsByPath={{ 'notes.txt': ['t1'] }}
        />
      </MemoryRouter>,
    )
    expect(screen.getByText('重要')).toBeInTheDocument()
  })

  it('割り当て済みタグがディレクトリ行にバッジ表示される', () => {
    render(
      <MemoryRouter>
        <EntryTable
          dirs={['sub/']}
          files={[]}
          previewableKeys={[]}
          prefix="" connectionId="c" bucket="b"
          allTags={ALL_TAGS}
          tagsByPath={{ 'sub/': ['t1'] }}
        />
      </MemoryRouter>,
    )
    expect(screen.getByText('重要')).toBeInTheDocument()
  })

  it('⋯ メニューの「タグを付ける」で TagPicker が開き、トグルすると onTagsChange が呼ばれる', async () => {
    vi.spyOn(api, 'assignTag').mockResolvedValue(undefined)
    const onTagsChange = vi.fn()
    render(
      <MemoryRouter>
        <SignedInAs role="curator">
          <EntryTable
            dirs={[]}
            files={[{ key: 'notes.txt', size: 10, lastModified: null }]}
            previewableKeys={['notes.txt']}
            prefix="" connectionId="c" bucket="b"
            allTags={ALL_TAGS}
            tagsByPath={{}}
            onTagsChange={onTagsChange}
          />
        </SignedInAs>
      </MemoryRouter>,
    )
    fireEvent.click(screen.getByRole('button', { name: 'notes.txtのアクション' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'タグを付ける' }))
    fireEvent.click(screen.getByRole('checkbox', { name: '重要' }))
    await Promise.resolve()
    await Promise.resolve()
    expect(onTagsChange).toHaveBeenCalledWith('notes.txt', ['t1'])
  })
})
