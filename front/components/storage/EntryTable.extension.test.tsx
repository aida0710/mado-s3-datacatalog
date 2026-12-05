import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { EntryTable } from './EntryTable'

function setPhoneWidth(phone: boolean) {
  vi.spyOn(window, 'matchMedia').mockImplementation(query => ({
    matches: phone,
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

const files = [
  { key: 'samples/take-03_normalized_final_v1.TXT', size: 5, lastModified: null },
  { key: 'samples/archive.tar.gz', size: 5, lastModified: null },
  { key: 'samples/README', size: 5, lastModified: null },
  { key: 'samples/.gitignore', size: 5, lastModified: null },
]

function renderTable() {
  render(
    <MemoryRouter>
      <EntryTable
        dirs={['samples/train.v2/']}
        files={files}
        previewableKeys={files.map(file => file.key)}
        prefix="samples/"
        connectionId="c"
        bucket="b"
      />
    </MemoryRouter>,
  )
}

/** 名前の列の文字で行を探し、拡張子の列 (名前のすぐ右) の文字を返す。 */
function extensionOf(name: string): string {
  const row = screen.getByText(name, { exact: true }).closest('tr')!
  return within(row).getAllByRole('cell')[1]!.textContent ?? ''
}

describe('EntryTable の拡張子の列', () => {
  it('名前のすぐ右に Ext の列を置き、最後の「.」より後ろを大文字・小文字のまま出す', () => {
    setPhoneWidth(false)
    renderTable()
    expect(screen.getAllByRole('columnheader').map(header => header.textContent)).toEqual(['Name', 'Ext', 'Size', 'Modified', '操作'])
    expect(extensionOf('take-03_normalized_final_v1.TXT')).toBe('TXT')
    expect(extensionOf('archive.tar.gz')).toBe('gz')
  })

  it('ディレクトリと拡張子の無いファイルは空にする', () => {
    setPhoneWidth(false)
    renderTable()
    expect(extensionOf('train.v2/')).toBe('')
    expect(extensionOf('README')).toBe('')
    expect(extensionOf('.gitignore')).toBe('')
  })

  it('640px 未満で Size と Modified の列を省いても、拡張子の列は残す', () => {
    setPhoneWidth(true)
    renderTable()
    expect(screen.getAllByRole('columnheader').map(header => header.textContent)).toEqual(['Name', 'Ext', '操作'])
    expect(extensionOf('take-03_normalized_final_v1.TXT')).toBe('TXT')
  })
})
