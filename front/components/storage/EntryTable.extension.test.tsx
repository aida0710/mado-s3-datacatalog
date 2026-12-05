import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { EntryTable } from './EntryTable'

/** 名前のほかの列 (拡張子・サイズ・更新日・操作) の幅の合計の見本。名前の列には 190px を残したいので、入れ物が 600px 未満で列を減らす。 */
const OTHER_COLUMNS_WIDTH = 410

/** 表の入れ物の幅を決める。jsdom は幅を計算しないので、表と見出しの測った値を差し替える。 */
function setContainerWidth(width: number) {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (this: HTMLElement) {
    return this.classList.contains('entry-table') ? width : 0
  })
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) {
    if (this.tagName === 'TABLE') return width
    if (this.tagName === 'TH') return width - OTHER_COLUMNS_WIDTH
    return 0
  })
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
    setContainerWidth(1200)
    renderTable()
    expect(screen.getAllByRole('columnheader').map(header => header.textContent)).toEqual(['Name', 'Ext', 'Size', 'Modified', '操作'])
    expect(extensionOf('take-03_normalized_final_v1.TXT')).toBe('TXT')
    expect(extensionOf('archive.tar.gz')).toBe('gz')
  })

  it('ディレクトリと拡張子の無いファイルは空にする', () => {
    setContainerWidth(1200)
    renderTable()
    expect(extensionOf('train.v2/')).toBe('')
    expect(extensionOf('README')).toBe('')
    expect(extensionOf('.gitignore')).toBe('')
  })

  it('表の入れ物が狭いと Size と Modified の列を名前の下の行へ回し、拡張子の列は残す', () => {
    setContainerWidth(412)
    renderTable()
    expect(screen.getAllByRole('columnheader').map(header => header.textContent)).toEqual(['Name', 'Ext', '操作'])
    expect(extensionOf('take-03_normalized_final_v1.TXT')).toBe('TXT')
    const row = screen.getByText('README', { exact: true }).closest('tr')!
    expect(row.querySelector('.entry-meta')).toHaveTextContent('5 B')
  })

  it('画面の幅によらず、名前の列に幅が残る入れ物なら列を減らさない', () => {
    // 画面の幅のクエリはすべて当てはまる (スマホの幅) ことにしても、入れ物の幅で決まる。
    vi.spyOn(window, 'matchMedia').mockImplementation(query => ({
      matches: true, media: query, onchange: null, addListener: () => {}, removeListener: () => {},
      addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false,
    }))
    setContainerWidth(600)
    renderTable()
    expect(screen.getAllByRole('columnheader').map(header => header.textContent)).toEqual(['Name', 'Ext', 'Size', 'Modified', '操作'])
  })
})
