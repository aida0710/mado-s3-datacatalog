import { useEffect, useId, useReducer, useRef } from 'react'
import { Link } from 'react-router-dom'
import { Search } from 'lucide-react'
import type { z } from 'zod'
import { api } from '../lib/api/client'
import type { ReadmeSearchHit, ReadmeSearchSnippet } from '../lib/api/types'
import { encPath } from '../lib/route'
import { SEARCH_INPUT_DEBOUNCE_MS } from '../lib/searchInputDebounce'
import { useCapabilities } from '../lib/useCapabilities'
import { localizeMessage } from '../i18n/localizeMessage'
import { getIntlLocale } from '../i18n/locale'
import { useLocale } from '../i18n/useLocale'
import { translate } from '../i18n/translate'

interface Props {
  connectionId: string
}

type Hit = z.infer<typeof ReadmeSearchHit>

/** API が検索を受け付ける語の長さ。1 文字では README のほとんどに当たり、絞り込みにならない。 */
const MIN_QUERY_LENGTH = 2

interface State {
  q: string
  hits: Hit[] | null
  loading: boolean
  error: string | null
}

type Action =
  | { type: 'setQ'; q: string }
  | { type: 'startSearch' }
  | { type: 'reset' }
  | { type: 'resetWithEmptyQ' }
  | { type: 'searchOk'; hits: Hit[] }
  | { type: 'searchErr'; error: string }

const initial: State = { q: '', hits: null, loading: false, error: null }

function reducer(s: State, a: Action): State {
  switch (a.type) {
    case 'setQ':
      return { ...s, q: a.q }
    case 'startSearch':
      return { ...s, loading: true, error: null }
    case 'reset':
      return { ...s, hits: null, loading: false, error: null }
    case 'resetWithEmptyQ':
      return { q: '', hits: null, loading: false, error: null }
    case 'searchOk':
      return { ...s, hits: a.hits, loading: false }
    case 'searchErr':
      return { ...s, error: a.error, loading: false }
  }
}

function fmtTime(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleDateString(getIntlLocale())
}

/** 一致した行の抜粋。一致した所を <mark> で示す。 */
function SearchSnippet({ snippet }: { snippet: z.infer<typeof ReadmeSearchSnippet> }) {
  const { text, match_start: start, match_length: length } = snippet
  return (
    <p className="readme-search__snippet">
      {text.slice(0, start)}
      {length > 0 && <mark>{text.slice(start, start + length)}</mark>}
      {text.slice(start + length)}
    </p>
  )
}

// 接続内の README 全文検索パネル。input ≥ 2 文字で debounce してリクエスト。
// 結果は最新版のみ対象、クリックでその prefix へ遷移する。
// 一覧の上にあってバケット名の絞り込みに見えやすいので、「READMEを検索」を欄の中に常に出す。
export function ReadmeSearchPanel({ connectionId }: Props) {
  useLocale()
  const caps = useCapabilities(connectionId)
  const [state, dispatch] = useReducer(reducer, initial)
  const { q, hits, loading, error } = state
  const inputId = useId()
  const trimmedQuery = q.trim()

  const debounceRef = useRef<number | null>(null)
  const sessionRef = useRef(0)

  // connectionId 切替時に検索状態をリセット (異なる接続に同じ q を引き継がない)。
  useEffect(() => {
    if (debounceRef.current != null) window.clearTimeout(debounceRef.current)
    sessionRef.current++
    dispatch({ type: 'resetWithEmptyQ' })
  }, [connectionId])

  const onChangeQ = (next: string) => {
    dispatch({ type: 'setQ', q: next })
    if (debounceRef.current != null) window.clearTimeout(debounceRef.current)
    if (next.trim().length < MIN_QUERY_LENGTH) {
      dispatch({ type: 'reset' })
      return
    }
    dispatch({ type: 'startSearch' })
    const sid = ++sessionRef.current
    debounceRef.current = window.setTimeout(() => {
      api.readmesSearch(connectionId, next.trim())
        .then(r => {
          if (sessionRef.current !== sid) return
          dispatch({ type: 'searchOk', hits: r.hits })
        })
        .catch((e: Error) => {
          if (sessionRef.current !== sid) return
          dispatch({ type: 'searchErr', error: e.message })
        })
    }, SEARCH_INPUT_DEBOUNCE_MS)
  }

  useEffect(() => {
    return () => {
      if (debounceRef.current != null) window.clearTimeout(debounceRef.current)
    }
  }, [])

  // 読み込みが無効な接続では README 検索の意味が無いのでパネルごと隠す。
  if (!caps.readmeRead) return null

  return (
    <section className="readme-search">
      {/* 隣の「S3 パスで移動」と同じ、虫眼鏡と枠の無い入力の帯 (共通の部品の .toolbar-search)。 */}
      <div className="toolbar-search" role="search">
        <Search size={16} aria-hidden="true" />
        <label className="readme-search__label" htmlFor={inputId}>{translate('readmeSearchPanel.searchReadme')}</label>
        <input
          id={inputId}
          type="search"
          placeholder={translate('readmeSearchPanel.wordsInTheContent')}
          value={q}
          onChange={e => onChangeQ(e.target.value)}
        />
        {loading && <span className="muted nowrap">{translate('common.searching')}</span>}
      </div>

      {trimmedQuery.length > 0 && trimmedQuery.length < MIN_QUERY_LENGTH && (
        <p className="muted readme-search__message">{translate('readmeSearchPanel.typeAtLeast2Characters')}</p>
      )}

      {error && <p className="notice error">{localizeMessage(error)}</p>}

      {hits !== null && hits.length === 0 && !loading && !error && (
        <p className="muted readme-search__message">{translate('readmeSearchPanel.noReadmeContains', { value0: trimmedQuery })}</p>
      )}

      {hits !== null && hits.length > 0 && (
        <ul className="readme-search__hits">
          {hits.map(h => {
            const to =
              `/storage/${encodeURIComponent(connectionId)}` +
              `/${encodeURIComponent(h.bucket)}/${encPath(h.prefix)}`
            return (
              <li key={`${h.bucket}/${h.prefix}`}>
                <Link to={to} className="readme-search__path">
                  <span className="muted">{h.bucket}/</span>
                  {h.prefix || translate('common.bucketRoot')}
                </Link>
                <SearchSnippet snippet={h.snippet} />
                <span className="muted">
                  {translate('common.lastBy')}{' '}{h.editor} · {fmtTime(h.edited_at)}
                </span>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
