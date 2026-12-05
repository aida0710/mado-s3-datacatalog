import { useEffect, useReducer, useRef, useState, type MouseEvent } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { api } from '../lib/api/client'
import type { z } from 'zod'
import { TarPreview } from '../lib/api/types'
import { ARCHIVE_ENTRY_ORDERS, arrangeArchiveEntries, type ArchiveEntryOrder } from '../lib/archiveEntries'
import { focusableDisabledProps } from '../lib/focusableDisabled'
import { fmtCount, fmtSize } from '../lib/format'
import { ArchiveEntryTable } from './ArchiveEntryTable'
import { TarEntryModal } from './TarEntryModal'
import { CacheBanner } from './storage/CacheBanner'
import { localizeMessage } from '../i18n/localizeMessage'
import { useLocale } from '../i18n/useLocale'
import { translate } from '../i18n/translate'

type Resp = z.infer<typeof TarPreview>
type Entry = Resp['entries'][number]
// モーダルを開くのに必要なのはエントリ名だけ (本文は name から自前でフェッチする)。
// permalink で来たエントリは今のページに載っているとは限らず size を引けないので、
// size / type は「載っていれば付ける」任意の飾りとして扱う。
type OpenedEntry = { name: string; size?: number; type?: string }

const PAGE_SIZE_OPTIONS = [10, 25, 50, 100] as const
// 10 件だと 60 件ほどの tar でも 7 ページになり、目当てのエントリを探すのにページ送りを繰り返す。
const DEFAULT_PAGE_SIZE = 50

interface Progress {
  entries: number
  bytes: number
  // 圧縮の tar だけ、オブジェクト全体のバイト数が分かる (無圧縮はヘッダーだけを拾い読みするので分母にならない)。
  totalBytes?: number
  requests: number
  mode: '' | 'range' | 'stream'
  startedAt: number
  elapsed: number
}

interface State {
  data: Resp | null
  offset: number
  pageSize: number
  error: string | null
  loading: boolean
  progress: Progress
}

type Action =
  | { type: 'startLoad' }
  | { type: 'setPageSize'; size: number }
  | { type: 'setMode'; mode: 'range' | 'stream' }
  | { type: 'incEntry' }
  | { type: 'progress'; bytes: number; requests?: number; totalBytes?: number }
  | { type: 'tick'; elapsed: number }
  | { type: 'loadOk'; data: Resp }
  | { type: 'loadErr'; error: string }
  | { type: 'pagePrev' }
  | { type: 'pageNext' }

function makeInitial(): State {
  // 関数 initializer 内なので Date.now() を呼んでも render の純粋性を破らない。
  return {
    data: null,
    offset: 0,
    pageSize: DEFAULT_PAGE_SIZE,
    error: null,
    loading: true,
    progress: { entries: 0, bytes: 0, requests: 0, mode: '', startedAt: Date.now(), elapsed: 0 },
  }
}

function reducer(s: State, a: Action): State {
  switch (a.type) {
    case 'startLoad':
      return {
        ...s,
        data: null,
        loading: true,
        error: null,
        // Date.now() を reducer 内で呼ぶ: render 関数 / JSX から直接 reachable
        // ではないので react-doctor の hydration ルールを回避できる。
        progress: { entries: 0, bytes: 0, requests: 0, mode: '', startedAt: Date.now(), elapsed: 0 },
      }
    case 'setPageSize':
      // pageSize 変更時は offset を 0 にリセットし load を開始する。
      return {
        ...s,
        pageSize: a.size,
        offset: 0,
        data: null,
        loading: true,
        error: null,
        progress: { entries: 0, bytes: 0, requests: 0, mode: '', startedAt: Date.now(), elapsed: 0 },
      }
    case 'setMode':
      return { ...s, progress: { ...s.progress, mode: a.mode } }
    case 'incEntry':
      return { ...s, progress: { ...s.progress, entries: s.progress.entries + 1 } }
    case 'progress':
      return {
        ...s,
        progress: {
          ...s.progress,
          bytes: a.bytes,
          totalBytes: a.totalBytes ?? s.progress.totalBytes,
          requests: a.requests ?? s.progress.requests,
        },
      }
    case 'tick':
      return { ...s, progress: { ...s.progress, elapsed: a.elapsed } }
    case 'loadOk':
      return { ...s, data: a.data, loading: false }
    case 'loadErr':
      return { ...s, error: a.error, loading: false }
    case 'pagePrev':
      return { ...s, offset: Math.max(0, s.offset - s.pageSize) }
    case 'pageNext':
      return { ...s, offset: s.offset + s.pageSize }
  }
}

export function PreviewArchive({ connectionId, bucket, k, initialEntry = null, onEntryChange }: {
  connectionId: string
  bucket: string
  k: string
  // 開いた状態で復元するエントリ名 (URL の ?entry=)。onEntryChange とセットで使う。
  initialEntry?: string | null
  onEntryChange?: (entryPath: string | null) => void
}) {
  useLocale()
  // 行クリックで積んだエントリ。size を出すためだけの enrichment で、開閉の真実源ではない。
  const [clicked, setClicked] = useState<Entry | null>(null)
  // 絞り込みと並べ替えは読み込んだページの中だけ。ページを送っても語と並び順は残す。
  const [query, setQuery] = useState('')
  const [order, setOrder] = useState<ArchiveEntryOrder>('archive')
  const [state, dispatch] = useReducer(reducer, undefined, makeInitial)
  const { data, offset, pageSize, error, loading, progress } = state
  // キーボードで押したページ送りのボタン。読み込みのあいだは一覧ごと進み具合の表示に替わり、フォーカスが body へ
  // 落ちるので、読み終えたら同じボタンへ戻す (Enter を続けて押してページを送れるように)。マウスで押したときは戻さない
  // (戻すとボタンが見える所まで、新しいページの下端へ送られる)。表示件数や再読み込みで読み直すときも戻さない。
  const [steppedPage, setSteppedPage] = useState<'previous' | 'next' | null>(null)
  const previousPageButton = useRef<HTMLButtonElement>(null)
  const nextPageButton = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    // 読み込みのあいだに別の所を押していたら、そちらを優先する。
    if (!data || steppedPage === null || document.activeElement !== document.body) return
    ;(steppedPage === 'next' ? nextPageButton : previousPageButton).current?.focus()
  }, [data, steppedPage])
  const stepPage = (step: 'previous' | 'next', event: MouseEvent<HTMLButtonElement>): void => {
    // Enter・Space で押したときの click は detail が 0 (押した回数を数えない)。
    setSteppedPage(event.detail === 0 ? step : null)
    dispatch({ type: step === 'next' ? 'pageNext' : 'pagePrev' })
  }

  // onEntryChange の有無で「URL 駆動」か「ローカル」かが決まる。
  //
  // このコンポーネントは PinnedPreviewCard からも描画され、ピンカードは <Routes> の
  // 外 (BottomDock) に居る。ここで自前で useSearchParams を読むと、別の tar の
  // permalink を開いただけでピン留め済みアーカイブのモーダルまで勝手に開いてしまう。
  // URL と繋ぐのは PreviewDrawer 経由の 1 経路だけ、と prop で線引きする。
  const urlDriven = onEntryChange != null
  const openEntry = (e: Entry): void => {
    setClicked(e)
    onEntryChange?.(e.name)
  }
  const closeEntry = (): void => {
    setClicked(null)
    onEntryChange?.(null)
  }

  // 当該アーカイブのキャッシュを丸ごと破棄して同じページを再取得。
  const forceRefresh = (): void => {
    setSteppedPage(null)
    api.invalidateTarPreview(connectionId, bucket, k)
    dispatch({ type: 'startLoad' })
    api.tarPreview({ connectionId, bucket, key: k, limit: pageSize, offset })
      .then(r => dispatch({ type: 'loadOk', data: r }))
      .catch((e: Error) => dispatch({ type: 'loadErr', error: e.message }))
  }

  useEffect(() => {
    let cancelled = false
    dispatch({ type: 'startLoad' })

    api.tarPreview({
      connectionId, bucket, key: k, limit: pageSize, offset,
      // 引数の型は api.tarPreview の TarPreviewCallbacks から決まる。ここで書き直すと、API が送る欄を足したときにずれる。
      onMode: mode => {
        if (!cancelled) dispatch({ type: 'setMode', mode })
      },
      onEntry: () => {
        if (!cancelled) dispatch({ type: 'incEntry' })
      },
      onProgress: ({ bytes, requests, totalBytes }) => {
        if (!cancelled) dispatch({ type: 'progress', bytes, requests, totalBytes })
      },
    })
      .then(r => { if (!cancelled) dispatch({ type: 'loadOk', data: r }) })
      .catch((e: Error) => { if (!cancelled) dispatch({ type: 'loadErr', error: e.message }) })
    return () => { cancelled = true }
  }, [connectionId, bucket, k, offset, pageSize])

  // ローディング中に経過時間カウンターを更新する。
  useEffect(() => {
    if (data || error) return
    const startedAt = progress.startedAt
    const t = setInterval(() => {
      dispatch({ type: 'tick', elapsed: (Date.now() - startedAt) / 1000 })
    }, 200)
    return () => clearInterval(t)
  }, [data, error, progress.startedAt])

  const sizeSelect = (
    <div className="preview-toolbar">
      <label className="preview-select">
        {translate('previewArchive.itemsPerPage')}<select
          value={pageSize}
          onChange={e => {
            setSteppedPage(null)
            dispatch({ type: 'setPageSize', size: Number(e.target.value) })
          }}
          disabled={loading}
        >
          {PAGE_SIZE_OPTIONS.map(n => (
            <option key={n} value={n}>{n}</option>
          ))}
        </select>
      </label>
      <CacheBanner
        fetchedAt={api.lastFetched.tar({ connectionId, bucket, key: k, limit: pageSize, offset })}
        revalidating={false}
        onRefresh={forceRefresh}
        compact
      />
    </div>
  )

  if (error) return <p className="notice error">{localizeMessage(error)}</p>
  if (!data) {
    return (
      <div className="preview-stack">
        {sizeSelect}
        <p className="muted mono">{loadingProgressText(progress)}</p>
      </div>
    )
  }

  const start = data.offset + 1
  const end = data.offset + data.entries.length
  const page = Math.floor(data.offset / pageSize) + 1
  // 続きが無いページまで来たら、ここまでの件数が全体の件数になる。
  const totalEntries = !data.hasMore && !data.truncated ? end : null
  const shownEntries = arrangeArchiveEntries(data.entries, { query, order })

  // 開いているエントリ。URL 駆動なら initialEntry が真実源なので、ブラウザの
  // 戻る/進むがそのままモーダルの開閉になる。size はページに載っていれば拾い、
  // 載っていなければ (permalink で 2 ページ目以降のエントリに直接来た場合)
  // 名前だけで開く — TarEntryModal は本文を name から自前でフェッチする。
  //
  // 空文字列は「無し」として扱う。tar のエントリ名が空になることはないし、
  // ?entry= (値なし) が来たときに名前が空のモーダルを開かせない。
  const openedEntry: OpenedEntry | null = urlDriven
    ? (!initialEntry
        ? null
        : data.entries.find(e => e.name === initialEntry)
          ?? (clicked?.name === initialEntry ? clicked : { name: initialEntry }))
    : clicked

  return (
    <div className="preview-stack">
      {sizeSelect}
      {data.truncated && (
        <p className="notice">{translate('previewArchive.theByteLimitHasBeenReachedNoMore')}</p>
      )}
      <div className="preview-toolbar">
        <input
          type="search"
          className="preview-archive-filter"
          value={query}
          onChange={event => setQuery(event.target.value)}
          placeholder={translate('previewArchive.filterThisPage')}
          aria-label={translate('previewArchive.filterThisPage')}
        />
        <label className="preview-select">
          {translate('previewArchive.order')}<select
            value={order}
            onChange={event => setOrder(ARCHIVE_ENTRY_ORDERS.find(value => value === event.target.value) ?? 'archive')}
          >
            {ARCHIVE_ENTRY_ORDERS.map(value => (
              <option key={value} value={value}>{orderLabel(value)}</option>
            ))}
          </select>
        </label>
      </div>
      <div>
        {shownEntries.length === 0 && query.trim() !== ''
          ? <p className="muted">{translate('previewArchive.noEntriesMatchOnThisPage', { value0: query.trim() })}</p>
          : (
            <ArchiveEntryTable
              connectionId={connectionId}
              bucket={bucket}
              archiveKey={k}
              entries={shownEntries}
              onOpen={openEntry}
            />
          )}
        <div className="table-footer">
          <span className="mono">
            {data.entries.length === 0
              ? translate('common.noEntries')
              : totalEntries != null
                ? translate('previewArchive.entriesOfTotal', { value0: `${start}-${end}`, value1: fmtCount(totalEntries) })
                : translate('previewArchive.entriesOnPageWithMore', { value0: `${start}-${end}`, value1: page })}
          </span>
          {/* 一覧のページャ (storage/Pager.tsx) と同じく、前後はアイコンのボタン。端のページでもフォーカスは残す。 */}
          <span>
            <button
              ref={previousPageButton}
              type="button"
              className="icon-button"
              {...focusableDisabledProps({ disabled: offset === 0, onClick: event => stepPage('previous', event) })}
              aria-label={translate('common.previousPage')}
              title={translate('common.previousPage')}
            >
              <ChevronLeft size={16} aria-hidden="true" />
            </button>
            <button
              ref={nextPageButton}
              type="button"
              className="icon-button"
              {...focusableDisabledProps({ disabled: !data.hasMore || data.truncated, onClick: event => stepPage('next', event) })}
              aria-label={translate('common.nextPage')}
              title={translate('common.nextPage')}
            >
              <ChevronRight size={16} aria-hidden="true" />
            </button>
          </span>
        </div>
      </div>
      {openedEntry && (
        <TarEntryModal
          connectionId={connectionId}
          bucket={bucket}
          archiveKey={k}
          entry={openedEntry}
          onClose={closeEntry}
        />
      )}
    </div>
  )
}

// 読み込み中の 1 行。圧縮の tar は全体のバイト数を分母にして、あとどれくらいかを出す。
function loadingProgressText(progress: Progress): string {
  const modeLabel =
    progress.mode === 'range' ? translate('previewArchive.fetchingParts')
    : progress.mode === 'stream' ? translate('previewArchive.decompressing')
    : translate('previewArchive.connecting')
  const bytes = progress.totalBytes
    ? translate('previewArchive.bytesOfTotal', {
      value0: fmtSize(progress.bytes),
      value1: fmtSize(progress.totalBytes),
      value2: Math.min(100, Math.floor(progress.bytes / progress.totalBytes * 100)),
    })
    : fmtSize(progress.bytes)
  return [
    `${modeLabel}…`,
    translate('previewArchive.entriesRead', { value0: progress.entries }),
    bytes,
    ...(progress.requests > 0 ? [translate('previewArchive.requests', { value0: progress.requests })] : []),
    `${progress.elapsed.toFixed(1)}s`,
  ].join(' · ')
}

function orderLabel(order: ArchiveEntryOrder): string {
  if (order === 'name') return translate('previewArchive.orderByName')
  if (order === 'size') return translate('previewArchive.orderBySize')
  return translate('previewArchive.orderInArchive')
}
