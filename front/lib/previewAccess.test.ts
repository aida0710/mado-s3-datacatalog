import { describe, expect, it } from 'vitest'
import { ALL_CAPABILITIES_ON } from './api/types'
import { hasViewablePreview, previewAccess } from './previewAccess'

const withCapabilities = (overrides: Partial<typeof ALL_CAPABILITIES_ON>) => ({ ...ALL_CAPABILITIES_ON, ...overrides })

describe('previewAccess', () => {
  it('単体ファイルの本文は preview の権限で決まる', () => {
    expect(previewAccess({ key: 'a/b.txt' }, withCapabilities({ preview: false })))
      .toEqual({ contentCapability: 'preview', content: false, audioInfo: false })
  })

  it('tar 自体と tar の中のエントリは archive の権限で決まる (preview が無効でも開ける)', () => {
    const capabilities = withCapabilities({ preview: false })
    expect(previewAccess({ key: 'a/shard.tar' }, capabilities).content).toBe(true)
    expect(previewAccess({ key: 'a/shard.tar', entryPath: 'u1.wav' }, capabilities)).toEqual(
      { contentCapability: 'archive', content: true, audioInfo: true },
    )
  })

  it('再生できない音声でも、解析が許されていれば見せられるものがある', () => {
    const access = previewAccess({ key: 'a/ch1.wav' }, withCapabilities({ preview: false }))
    expect(access).toEqual({ contentCapability: 'preview', content: false, audioInfo: true })
    expect(hasViewablePreview(access)).toBe(true)
  })

  it('プレビューも解析も無効なら見せられるものが無い', () => {
    const access = previewAccess({ key: 'a/ch1.wav' }, withCapabilities({ preview: false, audioInfo: false }))
    expect(hasViewablePreview(access)).toBe(false)
  })

  it('音声でなければ audioInfo の権限は見ない', () => {
    expect(previewAccess({ key: 'a/b.json' }, ALL_CAPABILITIES_ON).audioInfo).toBe(false)
  })
})
