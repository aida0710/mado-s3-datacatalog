import type { PlainMessageKey } from '../i18n/plainMessageKey'

// 入力欄と、その説明・誤りの文を読み上げで結びつける属性。FormField と、
// 一行に文言と欄を並べる部品 (接続のフォームの ValueChoice) で同じ id の決め方を使う。

/** 入力欄の id から、説明と誤りの文の id を作る。 */
export const fieldHelpId = (inputId: string) => `${inputId}-help`
export const fieldErrorId = (inputId: string) => `${inputId}-error`

/** 入力欄に付ける属性。誤りがあれば印を付け、説明と誤りの文を読み上げに結びつける。 */
export function fieldInputProps(
  inputId: string,
  { required = false, hasHelp = false, errorKey }: { required?: boolean; hasHelp?: boolean; errorKey?: PlainMessageKey },
) {
  const describedBy = [hasHelp ? fieldHelpId(inputId) : null, errorKey ? fieldErrorId(inputId) : null].filter(Boolean).join(' ')
  return {
    id: inputId,
    'aria-required': required || undefined,
    'aria-invalid': errorKey ? true : undefined,
    'aria-describedby': describedBy || undefined,
  }
}
