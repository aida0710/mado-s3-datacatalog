import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { ErrorNotice } from '@mado/design-system/react'
import { api } from '../lib/api/client'
import type { Tag } from '../lib/api/types'
import { EntryTable, type SelectFile } from './storage/EntryTable'
import { CacheBanner } from './storage/CacheBanner'
import { ScanModal } from './storage/ScanModal'
import { ScanSummary } from './storage/ScanSummary'
import { useScanAccess } from './storage/useScanAccess'
import { useDirectoryScan } from './storage/useDirectoryScan'
import { ConnectionRestrictionsNotice } from './storage/ConnectionRestrictionsNotice'
import { Pager, TopPager } from './storage/Pager'
import { SearchBar } from './storage/SearchBar'
import { TagFilterBar } from './storage/TagFilterBar'
import { ListingEmptyMessage, type EmptyListingReason } from './storage/ListingEmptyMessage'
import { isRetryable, toListingFailure } from './storage/listingFailure'
import { locationListingOf, type LocationListing } from './storage/locationListing'
import {
  firstEntryNumber, initialStorageBrowserState, storageBrowserReducer, type Cursor, type ListPage,
} from './storage/storageBrowserState'
import { useTagsEnabled } from '../lib/useFeatureEnabled'
import { useCapabilities } from '../lib/useCapabilities'
import { canPreviewFile } from '../lib/previewAccess'
import { createRevalidationReceiver } from '../lib/revalidationReceiver'
import { localizeMessage } from '../i18n/localizeMessage'
import { useLocale } from '../i18n/useLocale'
import { translate } from '../i18n/translate'

interface Props {
  connectionId: string
  bucket: string
  prefix: string
  onSelectFile?: SelectFile
  /** プレビューで開いているファイルのキー。表のその行を選択中にする。 */
  selectedKey?: string | null
  /** この場所の一覧について分かったこと (開けない・読めない・空か) を親へ知らせる。
   *  親はこれで README を出し分ける (開けなければ一覧ごと 1 つの案内に、読めなければ README を出さない)。 */
  onLocationListing?: (listing: LocationListing) => void
  /** 表示中の行のうち、プレビューで見せられるファイルのキー (一覧の並び) を親へ知らせる。
   *  親はドロワーの前後のボタンの行き先に使う。 */
  onPreviewableKeys?: (keys: readonly string[]) => void
}

// 検索 input の debounce 時間。ReadmeSearchPanel と揃える。
const SEARCH_DEBOUNCE_MS = 250

export function StorageBrowser({
  connectionId, bucket, prefix, onSelectFile, selectedKey = null, onLocationListing, onPreviewableKeys,
}: Props) {
  useLocale()
  const tagsEnabled = useTagsEnabled()
  const capabilities = useCapabilities(connectionId)
  const scanAccess = useScanAccess()
  const [state, dispatch] = useReducer(storageBrowserReducer, initialStorageBrowserState)
  const { q, submittedQ, recursive, page, history, pageIdx, loading, failure, revalidating, refreshing } = state

  // 並行 fetch (素早い prefix 切替 / 検索キー入力 / ページャ連打) で stale 応答を
  // 反映しないように「セッション ID」で gate する。bump → 以前の Promise は捨てる。
  const sessionRef = useRef(0)
  // 検索入力の debounce タイマー。
  const debounceRef = useRef<number | null>(null)

  const effectivePrefix = prefix + submittedQ

  // 単一ページ取得 (replace)。
  // force=true で forward navigation 時にキャッシュをバイパスする
  // (一部の S3 互換実装が cursor を進めずに同じトークンを返してくるとき、
  //  cache key 衝突で前ページのデータが返ってしまう問題への防衛)。
  const load = useCallback((cursor: Cursor, opts: { force?: boolean; refresh?: boolean } = {}) => {
    const sid = ++sessionRef.current
    const receiver = createRevalidationReceiver<ListPage>(value => {
      if (sessionRef.current === sid) dispatch({ type: 'loadOk', page: value })
    })
    api.list({
      connectionId, bucket, prefix: effectivePrefix, cursor,
      recursive,
      force: opts.force,
      refresh: opts.refresh,
      // 期限切れキャッシュが返ってきたときだけ呼ばれる。表示は stale のまま進み、
      // ここで受け取った Promise が解決したら差し替える。
      onRevalidate: fresh => {
        if (sessionRef.current !== sid) return
        dispatch({ type: 'revalidateStart' })
        fresh
          .then(r => {
            if (sessionRef.current !== sid) return
            receiver.receiveRevalidated(r)
            dispatch({ type: 'revalidateEnd' })
          })
          .catch(() => {
            if (sessionRef.current !== sid) return
            dispatch({ type: 'revalidateEnd' })
          })
      },
    })
      .then(r => {
        if (sessionRef.current !== sid) return
        receiver.receiveInitial(r)
      })
      .catch((e: unknown) => {
        if (sessionRef.current !== sid) return
        dispatch({ type: 'loadErr', failure: toListingFailure(e) })
      })
  }, [connectionId, bucket, effectivePrefix, recursive])

  // 接続/バケット/prefix/検索クエリ/再帰フラグのいずれかが変わったら 1 ページ目から fetch。
  // (load の deps が変わると ref 再生成 → ここが再 trigger される。)
  useEffect(() => {
    dispatch({ type: 'identityReset' })
    load(undefined)
  }, [load])

  // unmount 時に debounce タイマーを掃除する。
  useEffect(() => {
    return () => {
      if (debounceRef.current != null) window.clearTimeout(debounceRef.current)
    }
  }, [])

  // 検索 input: setQ + debounce → submitQuery (effective prefix が変わると
  // 上の load effect が再 fire される)。
  const onChangeQ = (next: string) => {
    dispatch({ type: 'setQ', q: next })
    if (debounceRef.current != null) window.clearTimeout(debounceRef.current)
    debounceRef.current = window.setTimeout(() => {
      dispatch({ type: 'submitQuery', q: next })
    }, SEARCH_DEBOUNCE_MS)
  }
  const onClearQ = () => {
    if (debounceRef.current != null) window.clearTimeout(debounceRef.current)
    dispatch({ type: 'setQ', q: '' })
    dispatch({ type: 'submitQuery', q: '' })
  }

  // 訪問済みページへのジャンプ。S3 は前方向 cursor のみなので、
  // history に積まれていないページにはこの API では飛べない。
  const goto = (idx: number): void => {
    if (idx < 0 || idx >= history.length || idx === pageIdx || loading) return
    const cursor = history[idx]
    dispatch({ type: 'startGoto', idx })
    load(cursor)
  }

  // 次ページ。current の応答に nextCursor が無ければ no-op。
  // 既に「戻る」で過去ページに居て、次の history が積まれているならそれを再利用。
  // 未訪問ページへ進むときは force:true でキャッシュをバイパスする。
  const next = (): void => {
    if (!page || loading || !hasNext) return
    const c = page.nextCursor
    if (!c) return
    if (pageIdx + 1 < history.length) {
      goto(pageIdx + 1)
    } else {
      dispatch({ type: 'startNext', cursor: c })
      load(c, { force: true })
    }
  }

  const prev = (): void => goto(pageIdx - 1)

  // 失敗したページを同じ cursor で読み直す。
  const retryPage = (): void => {
    dispatch({ type: 'startGoto', idx: pageIdx })
    load(history[pageIdx])
  }

  // 当該ディレクトリ全体のキャッシュを破棄して 1 ページ目から再 fetch。
  // refresh:true でサーバー側キャッシュも貫通する。これが無いとユーザーは
  // 最大 24 時間 古いデータから逃げられない。ページ送りの force とは別物で、
  // あちらを貫通させると dataset では 1 ページ送るのに 35 秒かかる。
  // その 35 秒のあいだ一覧が消えると空のディレクトリに見えるので、表示中のページは
  // 取得時刻ごと残し、期限切れキャッシュの再取得と同じ「更新しています」を出す。
  const forceRefresh = (): void => {
    api.invalidateList(connectionId, bucket, prefix)
    dispatch({ type: 'refreshStart' })
    load(undefined, { refresh: true })
  }

  // page 未取得時も依存配列へ毎回新しい [] を渡さない。
  const dirs = useMemo(() => page?.directories ?? [], [page?.directories])
  const files = useMemo(() => page?.files ?? [], [page?.files])

  // タグ: レジストリ全件 + 表示中の dirs/files 分のバッチ割り当てを取得する。
  // dirs/files が変わるたび (ページ送り・検索・prefix 遷移) に再取得する。
  const [allTags, setAllTags] = useState<Tag[]>([])
  const [dirTags, setDirTags] = useState<Record<string, string[]>>({})
  const [fileTags, setFileTags] = useState<Record<string, string[]>>({})
  const [selectedTagIds, setSelectedTagIds] = useState<Set<string>>(new Set())
  // 走査は「いま開いているディレクトリ」だけを対象にする (README と同じスコープ)。検索語は含めない:
  // 走査は数分かかり、ダイアログを閉じても帯で見張り続けるので、検索欄に打つたびに対象が変わると見失う。
  // 行の操作メニューから任意のサブディレクトリを走査する導線は作らない。
  const [scanOpen, setScanOpen] = useState(false)
  const scan = useDirectoryScan(connectionId, bucket, prefix)

  useEffect(() => {
    if (!tagsEnabled) return
    api.tags().then(setAllTags).catch(() => {})
  }, [connectionId, tagsEnabled])

  useEffect(() => {
    if (!tagsEnabled) return
    let cancelled = false
    Promise.all([
      api.tagAssignments({ connectionId, bucket, kind: 'prefix', paths: dirs }),
      api.tagAssignments({ connectionId, bucket, kind: 'file', paths: files.map(f => f.key) }),
    ]).then(([d, f]) => {
      if (cancelled) return
      setDirTags(d)
      setFileTags(f)
    }).catch(() => {})
    return () => { cancelled = true }
    // 割り当て API は表示キー集合が変わったときだけ引き直す。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connectionId, bucket, tagsEnabled, dirs.join(' '), files.map(f => f.key).join(' ')])

  const handleTagsChange = useCallback((path: string, tagIds: string[]) => {
    setDirTags(prev => (path in prev || dirs.includes(path)) ? { ...prev, [path]: tagIds } : prev)
    setFileTags(prev => (path in prev || files.some(f => f.key === path)) ? { ...prev, [path]: tagIds } : prev)
  }, [dirs, files])

  const tagsByPath = useMemo(() => ({ ...dirTags, ...fileTags }), [dirTags, fileTags])

  // 絞り込みチップの候補: 今表示中の行に実際に出現するタグと、選択中のタグ。
  // 選択中のタグはページを送って行が無くなっても残す。消えると、何で絞っているのか見えないまま一覧が空になる。
  const visibleTagIds = useMemo(() => new Set(Object.values(tagsByPath).flat()), [tagsByPath])
  const filterCandidates = useMemo(
    () => allTags.filter(t => visibleTagIds.has(t.id) || selectedTagIds.has(t.id)),
    [allTags, visibleTagIds, selectedTagIds],
  )

  const matchesSelectedTags = useCallback((path: string): boolean => {
    if (selectedTagIds.size === 0) return true
    const ids = tagsByPath[path] ?? []
    return ids.some(id => selectedTagIds.has(id))
  }, [selectedTagIds, tagsByPath])

  const visibleDirs = useMemo(() => dirs.filter(matchesSelectedTags), [dirs, matchesSelectedTags])
  const visibleFiles = useMemo(() => files.filter(f => matchesSelectedTags(f.key)), [files, matchesSelectedTags])
  // 行を押して開けるファイル。表の行の出し分け・↑↓ で開く先・ドロワーの前後のボタンで同じ並びを使う。
  const previewableKeys = useMemo(
    () => visibleFiles.filter(f => canPreviewFile(f.key, capabilities)).map(f => f.key),
    [visibleFiles, capabilities],
  )
  useEffect(() => {
    onPreviewableKeys?.(previewableKeys)
  }, [previewableKeys, onPreviewableKeys])

  const toggleTagFilter = useCallback((tagId: string) => {
    setSelectedTagIds(prev => {
      const next = new Set(prev)
      if (next.has(tagId)) next.delete(tagId); else next.add(tagId)
      return next
    })
  }, [setSelectedTagIds])

  // hasNext は「次がある」だけでなく「server が cursor を進めるか」も判定する。
  // 一部の S3 互換実装は IsTruncated=true でも ContinuationToken / 最終キーが
  // 進まないことがあり、その状態で「次」を押しても同じデータしか返らないため
  // 末尾扱いにして disable する。
  const hasNext = !!page?.nextCursor && page.nextCursor !== history[pageIdx]
  const cursorStuck = !!page?.nextCursor && !hasNext
  const isSearching = submittedQ.length > 0
  const pageEntryCount = dirs.length + files.length
  const shownEntryCount = visibleDirs.length + visibleFiles.length
  // 1 ページ目から失敗して行が 1 つも無いとき。空の表と「1〜0 件目」は空のディレクトリに見えるので出さない。
  const failedWithoutRows = failure !== null && page === null
  // 開いてすぐ失敗し、まだ何も入力していないとき。検索・絞り込みの帯は使い道が無く、空の一覧の一部に
  // 見えるので出さず、エラーだけにする。入力した検索語や再帰検索で失敗したときは、戻せるよう帯を残す。
  const showsOnlyFailure = failedWithoutRows && history.length === 1 && q === '' && !recursive && selectedTagIds.size === 0
  // 絞り込まない 1 ページ目の結果を親へ知らせる (README の出し分け)。読み込み中は前の答えのまま。
  const showsUnfilteredFirstPage = submittedQ === '' && !recursive && pageIdx === 0
  const listingPageEntryCount = page === null ? null : pageEntryCount
  const locationListing = useMemo(
    () => locationListingOf({ failure, loading, showsUnfilteredFirstPage, pageEntryCount: listingPageEntryCount }),
    [failure, loading, showsUnfilteredFirstPage, listingPageEntryCount],
  )
  useEffect(() => {
    if (locationListing) onLocationListing?.(locationListing)
  }, [locationListing, onLocationListing])
  const emptyReason: EmptyListingReason | null = (() => {
    if (loading || page === null || shownEntryCount > 0) return null
    if (pageEntryCount > 0) return { kind: 'filteredByTag', hiddenCount: pageEntryCount }
    if (isSearching) return recursive ? { kind: 'noRecursivePathMatch', query: submittedQ } : { kind: 'noPrefixMatch', query: submittedQ }
    if (recursive) return { kind: 'nothingUnderDirectory' }
    // S3 には空のディレクトリという物が無く、存在しないパスとも区別できない。バケットの直下だけは空と言い切れる。
    return prefix === '' ? { kind: 'emptyBucket' } : { kind: 'noObjectsAtPath' }
  })()

  return (
    <div className="storage-browser">
      {!showsOnlyFailure && <ConnectionRestrictionsNotice connectionId={connectionId} />}
      {/* 一覧の上の帯: 検索 (前方一致)・再帰検索・タグの絞り込み。 */}
      {!showsOnlyFailure && <div className="toolbar">
        <SearchBar
          q={q}
          recursive={recursive}
          isSearching={isSearching}
          onChangeQ={onChangeQ}
          onToggleRecursive={r => dispatch({ type: 'setRecursive', r })}
          onClear={onClearQ}
        />
        {tagsEnabled && (
          <TagFilterBar
            tags={filterCandidates}
            selected={selectedTagIds}
            onToggle={toggleTagFilter}
            onClear={() => setSelectedTagIds(new Set())}
            searchBelowHref={tagSearchBelowHref({ connectionId, bucket, prefix })}
          />
        )}
      </div>}

      {/* 進捗バー領域: 高さ 2px を常時確保しレイアウトシフトを避ける。
          再読み込み中は表示中の一覧の帯 (CacheBanner) が進み具合を出すので、ここでは出さない。 */}
      <div className="storage-busy-track storage-progress">
        {loading && !refreshing && <div role="progressbar" aria-label={translate('storageBrowser.loading')} className="storage-busy-bar" />}
      </div>

      {failure && (
        <ErrorNotice
          message={localizeMessage(failure.message)}
          retry={failedWithoutRows && isRetryable(failure) ? retryPage : undefined}
          retryLabel={translate('common.retry')}
        />
      )}

      {/* 読み込み中も操作は塞がない。再読み込みはサーバーキャッシュを貫通するので
          dataset では 35 秒かかり、その間ずっと触れないのは実用に耐えない。
          表示中の一覧を触っても困らない: プレビューはオブジェクトキーで開くので
          一覧の入れ替わりと独立で、ディレクトリ遷移は sessionRef が進行中の
          応答を破棄する。薄さは「更新中である」ことの合図として残す。 */}
      <div aria-busy={loading} className="entry-listing">
        {/* 「いつのデータか」は表の見出しの真上に置く。ページャの隅では
            視線が届かず、古いキャッシュを最新だと思って見てしまうため。 */}
        {!failedWithoutRows && (
          <>
            <CacheBanner
              fetchedAt={page?.cache ? new Date(page.cache.fetchedAt) : null}
              revalidating={revalidating || refreshing}
              onRefresh={forceRefresh}
              trailing={
                <>
                  <ScanSummary scan={scan} canStartScan={scanAccess.startBlockedReason === null} onOpen={() => setScanOpen(true)} />
                  {/* 2 ページ以上あるときは、表の上でもページを移れるようにする (100 行を下まで送らずに済む)。 */}
                  {(history.length > 1 || hasNext) && (
                    <TopPager
                      pageIdx={pageIdx}
                      hasNext={hasNext}
                      loading={loading}
                      firstEntryNumber={firstEntryNumber(state)}
                      pageEntryCount={pageEntryCount}
                      onPrev={prev}
                      onNext={next}
                    />
                  )}
                </>
              }
            />
            <EntryTable
              dirs={visibleDirs}
              files={visibleFiles}
              prefix={prefix}
              connectionId={connectionId}
              bucket={bucket}
              onSelectFile={onSelectFile}
              selectedKey={selectedKey}
              previewableKeys={previewableKeys}
              allTags={allTags}
              tagsByPath={tagsByPath}
              onTagsChange={handleTagsChange}
              tagsEnabled={tagsEnabled}
            />
          </>
        )}

        {emptyReason && (
          <ListingEmptyMessage reason={emptyReason} onClearTagFilter={() => setSelectedTagIds(new Set())} />
        )}

        {/* 2 ページ目以降で失敗したときは、前のページへ戻れるようページャを残す。 */}
        {!(failedWithoutRows && history.length === 1) && (
          <Pager
            pageIdx={pageIdx}
            history={history}
            hasNext={hasNext}
            cursorStuck={cursorStuck}
            loading={loading}
            firstEntryNumber={firstEntryNumber(state)}
            pageEntryCount={pageEntryCount}
            shownEntryCount={shownEntryCount}
            onPrev={prev}
            onNext={next}
            onGoto={goto}
          />
        )}
      </div>

      {/* 一覧の外に置く。読み込み中の一覧は薄くするので、中に置くとダイアログまで薄くなる。 */}
      {scanOpen && (
        <ScanModal
          connectionId={connectionId}
          bucket={bucket}
          prefix={prefix}
          scan={scan}
          scanAccess={scanAccess}
          onClose={() => setScanOpen(false)}
        />
      )}
    </div>
  )
}

/** 今の場所の配下を、タグ検索 (TagSearchView) で探す画面の URL。 */
function tagSearchBelowHref({ connectionId, bucket, prefix }: { connectionId: string; bucket: string; prefix: string }): string {
  const params = new URLSearchParams({ view: 'tags', bucket, prefix })
  return `/storage/${encodeURIComponent(connectionId)}/?${params}`
}
