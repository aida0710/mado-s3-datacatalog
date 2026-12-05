import { describe, expect, it } from 'vitest'
import { fileExtension } from './fileExtension'

describe('fileExtension', () => {
  it('パスの最後の名前から、最後の「.」より後ろを大文字・小文字のまま取り出す', () => {
    expect(fileExtension('logs/2026/Train.LOG')).toBe('LOG')
    expect(fileExtension('archive.tar.gz')).toBe('gz')
    expect(fileExtension('samples/take_v1.txt')).toBe('txt')
  })

  it('拡張子が無い名前とドットで始まる名前は空文字にする', () => {
    expect(fileExtension('etc/passwd')).toBe('')
    expect(fileExtension('.gitignore')).toBe('')
    expect(fileExtension('dir.v2/README')).toBe('')
  })
})
