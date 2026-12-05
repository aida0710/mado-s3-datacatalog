// S3 パスジャンプパネル — StorageIndex (バケット一覧) で README 検索の下に置く。
//
// `s3://bucket/prefix/` を貼り付けてバケット階層を 1 段ずつ潜らずに深い場所へ移動する。
// パスが不完全 (末尾が `/` でない) なら前方一致した結果を出す = `s3cmd ls s3://bucket/par`
// と同じ挙動。これは内部的に api.list({ connectionId, bucket, prefix }) を叩くだけで成立する
// (S3 が delimiter 付き ListObjects で prefix 前方一致を返すため)。
// フルキー (完全なオブジェクトキー) を貼った場合も、それを prefix とした前方一致で
// そのファイル 1 件がヒットする (= 単一ファイル検索)。
//
// 行のメニューの「Web URL をコピー」で写したこの画面の URL も受け付け、そのページへ移る。
// 「開く」リンクと Enter で移る先は lib/s3PathJump.ts の findOpenTarget が決める。

import { useEffect, useId, useReducer, useRef, type KeyboardEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowRight, File, Folder, Link2 } from 'lucide-react'
import { api } from '../lib/api/client'
import { fileLinkToDirRedirect, storageDirectoryHref } from '../lib/route'
import { findOpenTarget, readS3PathInput, type S3PathListing } from '../lib/s3PathJump'
import { localizeMessage } from '../i18n/localizeMessage'
import { useLocale } from '../i18n/useLocale'
import { translate } from '../i18n/translate'

interface Props {
  connectionId: string
}

interface State {
  raw: string
  loading: boolean
  error: string | null
  // s3://bucket/key としても Web URL としても読めない入力。打っている途中 (`s3:/` など) に
  // 毎回出さないよう、検索と同じだけ待ってから立てる。
  unreadable: boolean
  // 直近で成功した listing と、その時の bucket / prefix (表示名の相対計算に使う)。
  result: S3PathListing | null
}

type Action =
  | { type: 'setRaw'; raw: string }
  | { type: 'startSearch' }
  | { type: 'searchOk'; listing: S3PathListing }
  | { type: 'searchErr'; error: string }
  | { type: 'clear' }
  | { type: 'markUnreadable' }
  | { type: 'resetForConn' }

const initial: State = { raw: '', loading: false, error: null, unreadable: false, result: null }

function reducer(s: State, a: Action): State {
  switch (a.type) {
    case 'setRaw':         return { ...s, raw: a.raw, unreadable: false }
    case 'startSearch':    return { ...s, loading: true, error: null }
    case 'searchOk':       return { ...s, loading: false, error: null, result: a.listing }
    case 'searchErr':      return { ...s, loading: false, error: a.error, result: null }
    case 'clear':          return { ...s, loading: false, error: null, result: null }
    case 'markUnreadable': return { ...s, unreadable: true }
    case 'resetForConn':   return initial
  }
}

const SEARCH_DEBOUNCE_MS = 300

export function S3PathPanel({ connectionId }: Props) {
  useLocale()
  const helpId = useId()
  const [state, dispatch] = useReducer(reducer, initial)
  const { raw, loading, error, unreadable, result } = state
  const navigate = useNavigate()
  const debounceRef = useRef<number | null>(null)
  const sessionRef = useRef(0)
  // 末尾に / の無いパスで、一覧が届く前に Enter を押されたか。届いたときに移る先を確かめて移る。
  const enterPendingRef = useRef(false)

  // connectionId 切替時に状態をリセット (別接続に同じ入力を引き継がない)。
  useEffect(() => {
    if (debounceRef.current != null) window.clearTimeout(debounceRef.current)
    sessionRef.current++
    enterPendingRef.current = false
    dispatch({ type: 'resetForConn' })
  }, [connectionId])

  // 画面を離れたあとに届いた一覧で、Enter の続きとして移らないよう、進行中の検索を捨てる。
  useEffect(() => () => {
    if (debounceRef.current != null) window.clearTimeout(debounceRef.current)
    sessionRef.current++
  }, [])

  const input = readS3PathInput(raw, window.location.origin)
  const openTarget = findOpenTarget({ connectionId, input, listing: result, listingFailed: error !== null })

  const onChange = (next: string) => {
    dispatch({ type: 'setRaw', raw: next })
    if (debounceRef.current != null) window.clearTimeout(debounceRef.current)
    // 前の入力の検索が後から届いても、今の入力の結果として出さない。
    const sid = ++sessionRef.current
    enterPendingRef.current = false
    const nextInput = readS3PathInput(next, window.location.origin)
    if (nextInput.kind !== 's3') {
      dispatch({ type: 'clear' })
      if (nextInput.kind === 'unreadable') {
        debounceRef.current = window.setTimeout(() => dispatch({ type: 'markUnreadable' }), SEARCH_DEBOUNCE_MS)
      }
      return
    }
    const { bucket, prefix } = nextInput
    dispatch({ type: 'startSearch' })
    debounceRef.current = window.setTimeout(() => {
      api.list({ connectionId, bucket, prefix, recursive: false })
        .then(data => {
          if (sessionRef.current !== sid) return
          const listing = { bucket, prefix, data }
          dispatch({ type: 'searchOk', listing })
          if (!enterPendingRef.current) return
          enterPendingRef.current = false
          const target = findOpenTarget({ connectionId, input: nextInput, listing, listingFailed: false })
          if (target) navigate(target.href)
        })
        .catch((e: Error) => {
          if (sessionRef.current !== sid) return
          enterPendingRef.current = false
          dispatch({ type: 'searchErr', error: e.message })
        })
    }, SEARCH_DEBOUNCE_MS)
  }

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return
    if (openTarget) navigate(openTarget.href)
    // 貼ってすぐ Enter を押すと一覧がまだ届いていない。届いたときに移る先を確かめる。
    else if (loading) enterPendingRef.current = true
  }

  // 表示名: 入力 prefix の「最後の / まで」を剥がした相対パス (s3cmd ls 同様)。
  const relName = (full: string): string => {
    const p = result?.prefix ?? ''
    return full.slice(p.lastIndexOf('/') + 1)
  }

  const dirs = result?.data.directories ?? []
  const files = result?.data.files ?? []
  const isEmpty = result != null && dirs.length === 0 && files.length === 0
  const hasMore = !!result?.data.nextCursor

  return (
    <section className="s3-path">
      <div className="s3-path-row">
        <div className="toolbar-search">
          <Link2 size={16} aria-hidden="true" />
          <input
            type="search"
            placeholder={translate('sPathPanel.pasteS3Path')}
            aria-describedby={helpId}
            value={raw}
            onChange={e => onChange(e.target.value)}
            onKeyDown={onKeyDown}
            aria-label={translate('sPathPanel.goToS3Path')}
            spellCheck={false}
          />
          {loading && <span className="muted nowrap">{translate('common.searching')}</span>}
        </div>
        {openTarget && (
          <Link to={openTarget.href} className="s3-path-open">
            <ArrowRight size={14} aria-hidden="true" />
            {translate('common.openPath', { value0: openTarget.label })}
          </Link>
        )}
      </div>

      {/* 検索の決まりは placeholder に書かない。打ち始めると消え、狭い画面では途中で切れて読めない。 */}
      <p id={helpId} className="muted s3-path-note">{translate('sPathPanel.searchHelp')}</p>

      {unreadable && <p className="notice error">{translate('sPathPanel.enterAnS3PathOrAWebUrl')}</p>}

      {error && <p className="notice error">{localizeMessage(error)}</p>}

      {isEmpty && !loading && !error && (
        <p className="muted s3-path-note">{translate('sPathPanel.noMatchingPaths')}</p>
      )}

      {/* 一覧の下の端でなく上に出す。下に置くと 100 件を下まで送らないと目に入らない。 */}
      {hasMore && (
        <p className="muted s3-path-note">
          {translate('sPathPanel.tooManyResultsEnterAMoreSpecificPath')}</p>
      )}

      {result && (dirs.length > 0 || files.length > 0) && (
        <ul className="s3-path-results">
          {dirs.map(d => (
            <li key={d}>
              <Link to={storageDirectoryHref(connectionId, result.bucket, d)}>
                <Folder size={15} aria-hidden="true" />
                {relName(d)}
              </Link>
            </li>
          ))}
          {files.map(f => (
            <li key={f.key}>
              <Link to={fileLinkToDirRedirect(connectionId, result.bucket, f.key)}>
                <File size={15} aria-hidden="true" />
                {relName(f.key)}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
