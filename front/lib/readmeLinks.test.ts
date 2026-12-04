import { describe, expect, it } from 'vitest'
import { linkInsertionText, markdownLink, readmeRelativeHref } from './readmeLinks'

describe('readmeRelativeHref', () => {
  it('同じディレクトリのファイルは ./ から始まる', () => {
    expect(readmeRelativeHref('samples/validation/', 'samples/validation/utt-00001.wav')).toBe('./utt-00001.wav')
  })

  it('サブディレクトリへのリンクは末尾に / を付ける', () => {
    expect(readmeRelativeHref('samples/', 'samples/train/')).toBe('./train/')
  })

  it('上の階層や別の枝は ../ でたどる', () => {
    expect(readmeRelativeHref('samples/validation/', 'samples/train/utt-00001.json')).toBe('../train/utt-00001.json')
    expect(readmeRelativeHref('a/b/', 'c.txt')).toBe('../../c.txt')
  })

  it('バケット直下の README からも辿れる', () => {
    expect(readmeRelativeHref('', 'samples/validation/')).toBe('./samples/validation/')
  })

  it('README のあるディレクトリと同じ名前のファイルを、ディレクトリと取り違えない', () => {
    expect(readmeRelativeHref('a/', 'a')).toBe('../a')
  })

  it('空白・日本語・丸括弧はエンコードする', () => {
    expect(readmeRelativeHref('', 'メモ (1).txt')).toBe('./%E3%83%A1%E3%83%A2%20%281%29.txt')
  })
})

describe('markdownLink', () => {
  it('リンクの文字の角括弧をエスケープする', () => {
    expect(markdownLink('a[1].wav', './a%5B1%5D.wav')).toBe('[a\\[1\\].wav](./a%5B1%5D.wav)')
  })
})

describe('linkInsertionText', () => {
  it('行頭なら箇条書きの 1 行として改行まで入れる', () => {
    expect(linkInsertionText('[a](./a)', true)).toBe('- [a](./a)\n')
  })

  it('行の途中ならリンクだけを入れる', () => {
    expect(linkInsertionText('[a](./a)', false)).toBe('[a](./a)')
  })
})
