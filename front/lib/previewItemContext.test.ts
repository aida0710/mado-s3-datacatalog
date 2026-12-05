import { describe, expect, it } from 'vitest'
import { previewItemContexts, previewItemTitle, type PreviewItem } from './previewItemContext'
import { previewItemId } from './previewItemId'

function item(target: Omit<PreviewItem, 'id'>): PreviewItem {
  return { ...target, id: previewItemId(target) }
}

const names = new Map([['research', 'Research storage'], ['restricted', 'Restricted storage']])

function contextTexts(items: PreviewItem[]) {
  const contexts = previewItemContexts(items, names)
  return items.map(i => contexts.get(i.id)!.segments.map(s => (s.differs ? `[${s.text}]` : s.text)).join(' / '))
}

describe('previewItemContexts', () => {
  it('接続名・バケット・親フォルダを並べる', () => {
    expect(contextTexts([item({ connectionId: 'research', bucket: 'example-bucket', key: 'samples/train/a.wav' })]))
      .toEqual(['Research storage / example-bucket / samples/train'])
  })

  it('同じ名前のファイルが別の接続にあると、接続名を強調する', () => {
    expect(contextTexts([
      item({ connectionId: 'research', bucket: 'example-bucket', key: 'samples/metadata.json' }),
      item({ connectionId: 'restricted', bucket: 'example-bucket', key: 'samples/metadata.json' }),
    ])).toEqual([
      '[Research storage] / example-bucket / samples',
      '[Restricted storage] / example-bucket / samples',
    ])
  })

  it('同じ名前のファイルが別のフォルダにあると、フォルダを強調する', () => {
    expect(contextTexts([
      item({ connectionId: 'research', bucket: 'example-bucket', key: 'train/utt-1.wav' }),
      item({ connectionId: 'research', bucket: 'example-bucket', key: 'validation/utt-1.wav' }),
      item({ connectionId: 'research', bucket: 'example-bucket', key: 'validation/other.wav' }),
    ])).toEqual([
      'Research storage / example-bucket / [train]',
      'Research storage / example-bucket / [validation]',
      'Research storage / example-bucket / validation',
    ])
  })

  it('tar の中のエントリはアーカイブとエントリのフォルダを場所にする', () => {
    expect(contextTexts([
      item({ connectionId: 'research', bucket: 'example-bucket', key: 'shards/a.tar', entryPath: 'audio/u1.wav' }),
    ])).toEqual(['Research storage / example-bucket / shards/a.tar › audio'])
  })

  it('tar のエントリ名の先頭の「./」は、場所に出さない', () => {
    expect(contextTexts([
      item({ connectionId: 'research', bucket: 'example-bucket', key: 'shards/a.tar', entryPath: './u1.wav' }),
      item({ connectionId: 'research', bucket: 'example-bucket', key: 'shards/b.tar', entryPath: './audio/u2.wav' }),
    ])).toEqual([
      'Research storage / example-bucket / shards/a.tar',
      'Research storage / example-bucket / shards/b.tar › audio',
    ])
  })

  it('接続名を読めていない間とバケット直下では、その部分を出さない', () => {
    const target = item({ connectionId: 'unknown', bucket: 'example-bucket', key: 'top.wav' })
    expect(contextTexts([target])).toEqual(['example-bucket'])
  })
})

describe('previewItemTitle', () => {
  it('接続名を読めていれば、フルパスの前の行に出す', () => {
    const target = item({ connectionId: 'research', bucket: 'example-bucket', key: 'a.wav' })
    const context = previewItemContexts([target], names).get(target.id)
    expect(previewItemTitle(context, 's3://example-bucket/a.wav')).toBe('Research storage\ns3://example-bucket/a.wav')
    expect(previewItemTitle(undefined, 's3://example-bucket/a.wav')).toBe('s3://example-bucket/a.wav')
  })
})
