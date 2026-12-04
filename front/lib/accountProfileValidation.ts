import type { PlainMessageKey } from '../i18n/plainMessageKey'

// Account のプロフィール (表示名・ユーザー ID・署名) を送る前に確かめる。

/** ユーザー ID の規則。API (ProfileBody の username) と同じ。 */
const USERNAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/

export interface AccountProfileInput {
  displayName: string
  username: string
  signatureName: string
}

/** 欄の並び。いちばん上の誤りの欄へ移るのに使う。 */
export const ACCOUNT_PROFILE_FIELDS = ['displayName', 'username', 'signatureName'] as const
export type AccountProfileField = typeof ACCOUNT_PROFILE_FIELDS[number]
export type AccountProfileErrors = Partial<Record<AccountProfileField, PlainMessageKey>>

/** 空白を除いた値で確かめ、欄ごとの誤りを返す。空なら送ってよい。 */
export function validateAccountProfile(input: AccountProfileInput): AccountProfileErrors {
  const errors: AccountProfileErrors = {}
  if (!input.displayName.trim()) errors.displayName = 'accountProfileValidation.enterADisplayName'
  const username = input.username.trim()
  if (!username) errors.username = 'accountProfileValidation.enterAUserId'
  else if (!USERNAME_PATTERN.test(username)) errors.username = 'accountProfileValidation.userIdDoesNotMatchTheRule'
  if (!input.signatureName.trim()) errors.signatureName = 'accountProfileValidation.enterASignature'
  return errors
}
