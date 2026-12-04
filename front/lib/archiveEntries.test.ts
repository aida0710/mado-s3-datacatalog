import { describe, expect, it } from 'vitest'
import { arrangeArchiveEntries, isDirectoryEntry } from './archiveEntries'

const entries = [
  { name: './', size: 0, type: 'directory' },
  { name: './sample-10.wav', size: 300, type: 'file' },
  { name: './Sample-2.json', size: 20, type: 'file' },
  { name: './sample-1.wav', size: 100, type: 'file' },
]

const names = (list: { name: string }[]) => list.map(entry => entry.name)

describe('arrangeArchiveEntries', () => {
  it('語を含む名前だけを、大文字・小文字を区別せずに残す', () => {
    expect(names(arrangeArchiveEntries(entries, { query: ' sample-1 ', order: 'archive' })))
      .toEqual(['./sample-10.wav', './sample-1.wav'])
  })

  it('語が空ならアーカイブの中の順のまま全部を返し、元の配列は並べ替えない', () => {
    const arranged = arrangeArchiveEntries(entries, { query: '', order: 'name' })
    expect(names(arranged)).toEqual(['./', './sample-1.wav', './Sample-2.json', './sample-10.wav'])
    expect(names(entries)).toEqual(['./', './sample-10.wav', './Sample-2.json', './sample-1.wav'])
  })

  it('サイズの順では大きいものから並べる', () => {
    expect(names(arrangeArchiveEntries(entries, { query: 'sample', order: 'size' })))
      .toEqual(['./sample-10.wav', './sample-1.wav', './Sample-2.json'])
  })
})

describe('isDirectoryEntry', () => {
  it('ディレクトリのエントリだけを真にする', () => {
    expect(entries.map(isDirectoryEntry)).toEqual([true, false, false, false])
  })
})
