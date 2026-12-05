import type { ReactNode } from 'react'
import { fieldErrorId } from '../formFieldAttributes'
import { useLocale } from '../../i18n/useLocale'
import { translate } from '../../i18n/translate'
import type { PlainMessageKey } from '../../i18n/plainMessageKey'

interface ChoiceProps {
  control: ReactNode
  title: ReactNode
  help?: ReactNode
  /** 前提の設定の下に並ぶ深さ。前提に乗っていることを字下げで見せる。 */
  depth?: number
}

/** 字下げの深さを、選択肢の行のクラスにする。CSS は 3 段まで用意している。 */
const MAX_CHOICE_DEPTH = 3
const depthClass = (depth: number) => (depth > 0 ? ` choice--depth-${Math.min(depth, MAX_CHOICE_DEPTH)}` : '')

/** 説明つきの選択肢の一行。チェックボックス・ラジオは左、文言は右。 */
export function Choice({ control, title, help, depth = 0 }: ChoiceProps) {
  useLocale()
  return (
    <label className={`choice${depthClass(depth)}`}>
      {control}
      <span>
        <strong>{title}</strong>
        {help && <small>{help}</small>}
      </span>
    </label>
  )
}

interface ValueChoiceProps extends ChoiceProps {
  /** 欄の下に出す誤り。入力欄には fieldInputProps で同じ inputId の aria-describedby を付ける。 */
  error?: { inputId: string; key: PlainMessageKey }
}

/** 値を選ぶ・入れる設定の一行。文言は左、選択肢や数値の欄は右 (狭い画面では下)。 */
export function ValueChoice({ control, title, help, depth = 0, error }: ValueChoiceProps) {
  useLocale()
  return (
    <label className={`choice choice--value${depthClass(depth)}`}>
      <span>
        <strong>{title}</strong>
        {help && <small>{help}</small>}
      </span>
      {control}
      {error && <small className="field-error choice__error" id={fieldErrorId(error.inputId)}>{translate(error.key)}</small>}
    </label>
  )
}
