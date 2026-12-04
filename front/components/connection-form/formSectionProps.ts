import type { Dispatch } from 'react'
import type { Action, FormState, ValidatedField } from '../../lib/connectionFormState'

/** 接続のフォームの区切りの部品が受け取るもの。状態を読み、変更は dispatch で親の reducer へ渡す。 */
export interface FormSectionProps {
  state: FormState
  dispatch: Dispatch<Action>
  /** 入力欄の id の頭。同じ画面に二つのフォームを開いても id がぶつからないようにする。 */
  idPrefix: string
}

/** 欄の誤りを出す入力欄の id。最初の誤りの欄へ移るとき (ConnectionForm) にも同じ id を引く。 */
export const fieldId = (idPrefix: string, field: ValidatedField) => `${idPrefix}-${field}`
