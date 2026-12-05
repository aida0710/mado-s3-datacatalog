import { z } from 'zod'
import { USERNAME_PATTERN } from '../shared/username-rule.js'
import { PASSWORD_MAX_BYTES, PASSWORD_MIN_BYTES, isAcceptablePasswordLength } from './password.js'

// ユーザーの管理（admin-users）と本人のプロフィール・パスワード（auth）が受け取る項目の検証。
// 落ちた理由はinvalidRequestが「項目名: 文」で返すので、文にはどんな値なら通るかを書く。

// 画面のpattern属性と同じvフラグで読む。
const USERNAME_REGEX = new RegExp(`^(?:${USERNAME_PATTERN})$`, 'v')
const NAME_MAX_LENGTH = 128
// RFC 5321 のメールアドレスの長さの上限。
const EMAIL_MAX_LENGTH = 320

export const Username = z.string().trim().regex(USERNAME_REGEX, {
  error: 'must start with a letter or digit and contain only letters, digits, "_", "." and "-" (up to 64 characters)',
})

/** 表示名と署名に共通の長さの決まり。 */
function nameField() {
  const rule = `must be 1 to ${NAME_MAX_LENGTH} characters`
  return z.string().trim().min(1, { error: rule }).max(NAME_MAX_LENGTH, { error: rule })
}
export const DisplayName = nameField()
export const SignatureName = nameField()

export const Email = z.email({ error: 'must be a valid email address' }).max(EMAIL_MAX_LENGTH, {
  error: `must be at most ${EMAIL_MAX_LENGTH} characters`,
})

/** 新しく保存するパスワード。長さは文字数ではなく UTF-8 の byte で見る (password.ts と同じ基準)。 */
export const NewPassword = z.string().refine(password => isAcceptablePasswordLength(password), {
  error: `must be ${PASSWORD_MIN_BYTES} to ${PASSWORD_MAX_BYTES} bytes`,
})
