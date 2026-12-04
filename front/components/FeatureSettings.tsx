import { useEffect, useReducer } from 'react'
import { api } from '../lib/api/client'
import { announceTagsEnabled } from '../lib/useFeatureEnabled'
import { useHasPermission } from '../lib/useHasPermission'
import { ViewOnlyNote } from './PermissionNotice'
import { SettingsSectionHeader } from './SettingsSectionHeader'
import { localizeMessage } from '../i18n/localizeMessage'
import { useLocale } from '../i18n/useLocale'
import { translate } from '../i18n/translate'

// 機能の全体トグル。app_settings の 1 行 = 1 機能で、値は 'true' / 'false' の文字列。
// 「行が無い / 'false' 以外」は有効 — 設定行を消しても既存機能が消えないように。
// announce: 切り替えた値を、いま開いている画面のその機能の hook へ知らせる。
const FEATURES = [
  {
    key: 'tags_enabled',
    get label() { return translate('featureSettings.showTags') },
    get help() { return translate('featureSettings.disablingThisHidesTagBadgesFiltersSearchAnd') },
    announce: announceTagsEnabled,
  },
] as const

type FeatureKey = (typeof FEATURES)[number]['key']

interface State {
  enabled: Record<FeatureKey, boolean>
  loading: boolean
  error: string | null
}

type Action =
  | { type: 'loadOk'; enabled: Record<FeatureKey, boolean> }
  | { type: 'loadErr'; error: string }
  | { type: 'set'; key: FeatureKey; value: boolean }
  | { type: 'saveErr'; error: string }

// useState のセッターを useEffect 内で直接呼ぶと react-hooks/set-state-in-effect
// (eslint) に引っかかるため、既存の TagsSettings / ReadmeSearchPanel と同じく
// useReducer + dispatch で持つ。
function reducer(s: State, a: Action): State {
  switch (a.type) {
    case 'loadOk':
      return { enabled: a.enabled, loading: false, error: null }
    case 'loadErr':
      return { ...s, loading: false, error: a.error }
    case 'set':
      return { ...s, enabled: { ...s.enabled, [a.key]: a.value }, error: null }
    case 'saveErr':
      return { ...s, error: a.error }
  }
}

const ALL_ENABLED = Object.fromEntries(
  FEATURES.map(f => [f.key, true]),
) as Record<FeatureKey, boolean>

// 機能の表示/非表示。設定はアプリ全体で共有する。
// 接続ごとの権限 (ConnectionForm の「この接続で許可する操作」) とは別物 —
// あちらは S3 への操作を止めるもので、こちらは単なる画面の出し分け。
export function FeatureSettings() {
  useLocale()
  const [state, dispatch] = useReducer(reducer, {
    enabled: ALL_ENABLED, loading: true, error: null,
  })
  // 切り替えの保存は settings:manage (API の検査と同じ)。無ければ今の値を見せるだけにする。
  const canChange = useHasPermission('settings:manage')

  useEffect(() => {
    let cancelled = false
    api.settings()
      .then(s => {
        if (cancelled) return
        dispatch({
          type: 'loadOk',
          enabled: Object.fromEntries(
            FEATURES.map(f => [f.key, s[f.key] !== 'false']),
          ) as Record<FeatureKey, boolean>,
        })
      })
      .catch((e: Error) => { if (!cancelled) dispatch({ type: 'loadErr', error: e.message }) })
    return () => { cancelled = true }
  }, [])

  const toggle = async (feature: (typeof FEATURES)[number], next: boolean) => {
    // 楽観更新。失敗したら元に戻してエラーを出す (TagPicker と同じ方針)。
    // 同じ画面のタグの管理なども、切り替えた時点で出し分ける。
    dispatch({ type: 'set', key: feature.key, value: next })
    feature.announce(next)
    try {
      await api.putSetting(feature.key, next ? 'true' : 'false')
    } catch (e) {
      dispatch({ type: 'set', key: feature.key, value: !next })
      feature.announce(!next)
      dispatch({ type: 'saveErr', error: (e as Error).message })
    }
  }

  return (
    <section className="settings-column">
      <SettingsSectionHeader title={translate('section.features')} />
      {!canChange && <ViewOnlyNote permission="settings:manage" />}

      {state.error && <p className="notice error">{localizeMessage(state.error)}</p>}

      <div className="choice-list">
        {FEATURES.map(feature => (
          <label key={feature.key} className="choice">
            <input
              type="checkbox"
              aria-label={feature.label}
              aria-describedby={`feature-${feature.key}-help`}
              checked={state.enabled[feature.key]}
              disabled={state.loading || !canChange}
              onChange={e => void toggle(feature, e.target.checked)}
            />
            <span>
              <strong>{feature.label}</strong>
              <small id={`feature-${feature.key}-help`}>{feature.help}</small>
            </span>
          </label>
        ))}
      </div>
    </section>
  )
}
