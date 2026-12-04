import { useEffect, useReducer } from 'react'
import { api } from './api/client'

// 機能の全体トグル (Settings → 機能)。接続ごとの権限 (useCapabilities) とは別物で、
// こちらは「mado S3 Data Catalog 全体でその機能を出すか」だけを決める表示上の設定。
//
// 既定は true。マイグレーションの初期値と揃えてあるので、通常は導線が
// 一瞬消えてから出る、という挙動にならない。オフにしている場合だけ、
// 設定が届いた時点で消える。
//
// キャッシュは持たない。Settings で切り替えた結果が次の画面遷移で
// すぐ反映されてほしいため (リクエストは設定表 1 行の取得のみ)。
// 同じ画面に出ている分 (Settings のタグの管理など) は、切り替えた時点で announceTagsEnabled が
// 知らせて切り替える。
//
// useState のセッターを useEffect 内で直接呼ぶと react-hooks/set-state-in-effect
// (eslint) に引っかかるので useReducer + dispatch で持つ。

type TagsEnabledListener = (enabled: boolean) => void

/** いま描かれている useTagsEnabled。announceTagsEnabled で一斉に切り替える。 */
const tagsEnabledListeners = new Set<TagsEnabledListener>()

/**
 * Settings で「タグを表示する」を切り替えたときに呼ぶ。開いている画面の useTagsEnabled を、
 * 次の画面遷移を待たずに切り替える。保存に失敗して戻すときも、戻した値で呼ぶ。
 */
export function announceTagsEnabled(enabled: boolean): void {
  for (const listener of tagsEnabledListeners) listener(enabled)
}

/** タグ関連の導線 (バッジ / 絞り込み / タグ検索 / Settings のタグ管理) を出すか。 */
export function useTagsEnabled(): boolean {
  const [enabled, dispatch] = useReducer((_: boolean, next: boolean) => next, true)

  useEffect(() => {
    // 取得の応答より先に切り替えが知らされたら、切り替え前の値を持つ応答で戻さない。
    let ignoreFetchedValue = false
    const listener: TagsEnabledListener = next => {
      ignoreFetchedValue = true
      dispatch(next)
    }
    tagsEnabledListeners.add(listener)
    api.settings()
      .then(s => { if (!ignoreFetchedValue) dispatch(s.tags_enabled !== 'false') })
      // 取得失敗時は既定 (true) のまま。設定 API が落ちても既存機能は使える。
      .catch(() => {})
    return () => {
      ignoreFetchedValue = true
      tagsEnabledListeners.delete(listener)
    }
  }, [])

  return enabled
}
