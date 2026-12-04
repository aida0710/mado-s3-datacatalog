import { classify } from './api/mime'

/**
 * 一覧の行のメニューとプレビューのドロワーで、そのファイルにピン留めを出すか。両方で同じ判定にする。
 *
 * - tar アーカイブ自体は留めない。中のエントリを、エントリのメニューから留める。
 * - プレビューで見せられるもの (hasViewablePreview) が無いファイルも留めない。留めても理由しか
 *   出ないカードが増えるだけなので。
 */
export function canPinFile({ key, viewable }: { key: string; viewable: boolean }): boolean {
  return viewable && classify(key) !== 'archive'
}
