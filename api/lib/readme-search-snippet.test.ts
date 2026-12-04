import { describe, expect, it } from 'vitest'
import { escapeLikePattern, readmeSearchSnippet } from './readme-search-snippet.js'

function highlighted(snippet: { text: string; match_start: number; match_length: number }): string {
  const { text, match_start: start, match_length: length } = snippet
  return `${text.slice(0, start)}[${text.slice(start, start + length)}]${text.slice(start + length)}`
}

describe('readmeSearchSnippet', () => {
  it('一致した行だけを抜き出し、一致した所を指す', () => {
    const excerpt = '## 読み込み例\n\n```python\nimport soundfile as sf\naudio, rate = sf.read("a.wav")\n```'
    expect(highlighted(readmeSearchSnippet(excerpt, 'SoundFile'))).toBe('import [soundfile] as sf')
  })

  it('長い行は一致の前後を切り、切ったところに … を付ける', () => {
    const excerpt = 'あ'.repeat(200) + 'needle' + 'い'.repeat(200)
    const snippet = readmeSearchSnippet(excerpt, 'needle')
    expect(snippet.text).toBe('…' + 'あ'.repeat(60) + 'needle' + 'い'.repeat(60) + '…')
    expect(highlighted(snippet)).toContain('[needle]')
  })

  it('見つからなければ頭の行を強調なしで返す', () => {
    const snippet = readmeSearchSnippet('first line\nsecond', 'zzz')
    expect(snippet).toEqual({ text: 'first line', match_start: 0, match_length: 0 })
  })

  it('正規表現の記号を含む語でも、文字どおりに探す', () => {
    expect(highlighted(readmeSearchSnippet('rate = 1.5 (x)', '1.5 (x)'))).toBe('rate = [1.5 (x)]')
  })
})

describe('escapeLikePattern', () => {
  it('% _ \\ を文字として扱うようエスケープする', () => {
    expect(escapeLikePattern('100%_a\\b')).toBe('100\\%\\_a\\\\b')
  })
})
