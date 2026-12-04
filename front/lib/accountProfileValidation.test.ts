import { describe, expect, it } from 'vitest'
import { validateAccountProfile } from './accountProfileValidation'

const valid = { displayName: '田中', username: 'tanaka', signatureName: 'tanaka' }

// ユーザー ID は API と Access の入力欄と同じ規則 (api/shared/username-rule.ts) で確かめる。
describe('validateAccountProfile のユーザー ID', () => {
  it.each(['a', 'Tanaka.Taro_2-x', 'a'.repeat(64)])('「%s」は通す', username => {
    expect(validateAccountProfile({ ...valid, username })).toEqual({})
  })

  it.each(['-tanaka', '.tanaka', 'tanaka taro', 'たなか', 'a'.repeat(65)])('「%s」は規則に合わないと返す', username => {
    expect(validateAccountProfile({ ...valid, username }).username).toBe('accountProfileValidation.userIdDoesNotMatchTheRule')
  })
})
