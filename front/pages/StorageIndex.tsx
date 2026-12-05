import {useCallback, useEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode} from 'react'
import {createPortal, flushSync} from 'react-dom'
import {Link, useNavigate, useSearchParams} from 'react-router-dom'
import {Gauge, Tags} from 'lucide-react'
import {ErrorNotice} from '@mado/design-system/react'
import {api} from '../lib/api/client'
import {ConnectionSwitcher} from '../components/ConnectionSwitcher'
import {ReadmeSearchPanel} from '../components/ReadmeSearchPanel'
import {S3PathPanel} from '../components/S3PathPanel'
import {CacheBanner} from '../components/storage/CacheBanner'
import {StorageLocationUnavailable} from '../components/storage/StorageLocationUnavailable'
import {isLocationUnavailable, isRetryable, toListingFailure, type ListingFailure} from '../components/storage/listingFailure'
import {TagBadge} from '../components/TagBadge'
import {TagPicker} from '../components/TagPicker'
import {TagSearchView} from '../components/TagSearchView'
import {ViewBreadcrumb} from '../components/ViewBreadcrumb'
import {useTagsEnabled} from '../lib/useFeatureEnabled'
import {useConnection} from '../lib/connectionContext'
import {capacityMeasuringNotAllowedReason} from '../lib/capacityMeasuringNotAllowedReason'
import {useHasPermission} from '../lib/useHasPermission'
import {useCanEditTagAssignments} from '../lib/useCanEditTagAssignments'
import {ViewOnlyNote} from '../components/PermissionNotice'
import {translateInternalPermission} from '../i18n/translateInternalPermission'
import {ActionMenu, type MenuItem} from '../components/ActionMenu'
import {urlCopyItem} from '../components/urlCopyItem'
import {absoluteUrl} from '../lib/route'
import {fmtDateTime} from '../lib/format'
import type {ListBuckets, Tag} from '../lib/api/types'
import {createRevalidationReceiver} from '../lib/revalidationReceiver'
import {isOwnRowKey, useTableRowNavigation, type RowNavigationProps} from '../lib/useTableRowNavigation'
import { useLocalizedMemo } from '../i18n/useLocalizedMemo'
import { localizeMessage } from '../i18n/localizeMessage'
import { useLocale } from '../i18n/useLocale'
import { translate } from '../i18n/translate'

interface BucketRow {
    name: string;
    creationDate: string | null
}

interface Props {
    connectionId: string
}

const EMPTY_FAVORITES = new Set<string>()
const EMPTY_BUCKETS: BucketRow[] = []

export default function StorageIndex({connectionId}: Props) {
  useLocale()
    const [searchParams] = useSearchParams()
    const indexHref = `/storage/${encodeURIComponent(connectionId)}/`
    const [loadedBucketList, setLoadedBucketList] = useState<ListBuckets | null>(null)
    // 関数形式: そうしないと毎レンダ new Set() が走って即破棄される。
    const [loadedFavorites, setLoadedFavorites] = useState<Set<string>>(() => new Set())
    const [loadError, setLoadError] = useState<{connectionId: string; failure: ListingFailure} | null>(null)
    const [loadedConnectionId, setLoadedConnectionId] = useState<string | null>(null)
    const [refreshingBuckets, setRefreshingBuckets] = useState(false)
    // 期限切れキャッシュを表示したまま裏でバケット一覧を再取得中か。
    const [revalidating, setRevalidating] = useState(false)
    // 遅い応答が接続切替をまたいで届いたときに別接続のバケットを描かないための gate。
    const sessionRef = useRef(0)
    const bucketList = loadedConnectionId === connectionId ? loadedBucketList : null
    const buckets = bucketList?.buckets ?? EMPTY_BUCKETS
    const favorites = loadedConnectionId === connectionId ? loadedFavorites : EMPTY_FAVORITES
    const failure = loadError?.connectionId === connectionId ? loadError.failure : null
    // 一覧を 1 度も読めずに失敗したとき (キーが通らない・S3 に届かないなど)。README の検索・S3 パス・
    // 容量・タグ検索も同じ理由で失敗するか、開いた先で同じエラーになるので出さず、エラーを 1 か所に
    // まとめる (ディレクトリの一覧と同じ)。使用中の切り替えや再読み込みの失敗では、読めた一覧を残す。
    const failedWithoutBuckets = failure !== null && bucketList === null
    // 接続切替直後は effect で同期 setState せず、取得済み identity との差から
    // loading を導出する。旧接続の一覧も新しい接続へ一瞬表示されない。
    const loading = refreshingBuckets || loadedConnectionId !== connectionId

    // opts.refresh は再読み込みからのみ true。通常のロードで貫通させると
    // サーバーキャッシュの意味が無くなる。
    const refresh = useCallback((opts: { refresh?: boolean } = {}) => {
        const sid = ++sessionRef.current
        const current = (): boolean => sessionRef.current === sid
        const receiver = createRevalidationReceiver<ListBuckets>(value => {
            if (current()) setLoadedBucketList(value)
        })
        Promise.all([
            api.buckets(connectionId, {
                refresh: opts.refresh,
                // 期限切れキャッシュが返ってきたときだけ呼ばれる。
                onRevalidate: fresh => {
                    if (!current()) return
                    setRevalidating(true)
                    fresh
                        .then(r => { if (current()) { receiver.receiveRevalidated(r); setRevalidating(false) } })
                        .catch(() => { if (current()) setRevalidating(false) })
                },
            }),
            api.favorites(connectionId),
        ])
            .then(([bucketsRes, favs]) => {
                if (!current()) return
                receiver.receiveInitial(bucketsRes)
                setLoadedFavorites(new Set(favs))
                setLoadError(null)
                setLoadedConnectionId(connectionId)
            })
            .catch((cause: unknown) => {
                if (!current()) return
                setLoadError({connectionId, failure: toListingFailure(cause)})
                setLoadedConnectionId(connectionId)
            })
            .finally(() => { if (current()) setRefreshingBuckets(false) })
    }, [connectionId])

    const forceRefresh = useCallback(() => {
        setRefreshingBuckets(true)
        setLoadError(null)
        api.invalidateBuckets(connectionId)
        api.invalidateFavorites(connectionId)
        refresh({ refresh: true })
    }, [connectionId, refresh])

    useEffect(() => {
        refresh()
    }, [refresh])

    const tagsEnabled = useTagsEnabled()
    // 容量を計測できない接続では値が増えないので、容量メトリクスの画面への導線を出さない (使えない操作は出さない)。
    // 判断は容量メトリクスの画面の帯と同じ。画面を URL で直接開けば、計測できない理由と計測済みの値が出る。
    const capacityMeasurable = capacityMeasuringNotAllowedReason(useConnection()) === null
    // 使用中に入れるのは favorites:write、外すのは favorites:delete (API の検査と同じ)。
    const canAddToInUse = useHasPermission('favorites:write')
    const canRemoveFromInUse = useHasPermission('favorites:delete')
    const canEditTagAssignments = useCanEditTagAssignments()
    const [allTags, setAllTags] = useState<Tag[]>([])
    const [bucketTags, setBucketTags] = useState<Record<string, string[]>>({})

    useEffect(() => { api.tags().then(setAllTags).catch(() => {}) }, [connectionId])

    // storage_tag_assignments は (connection_id, bucket, target_kind, target_path) で
    // 一意 — kind='bucket' の対象は「bucket カラムそのもの」で path は常に '' (Task 3)。
    // つまりここで欲しいのは「複数バケットそれぞれの kind='bucket' タグ」であり、
    // api.tagAssignments({ connectionId, bucket, kind, paths }) の「1 bucket 固定 + 複数 path の
    // バッチ」という軸とは合わない。bucket 数ぶん並列 Promise.all で取得する
    // (ラボ規模の bucket 数を想定。数百件規模になったら bucket 複数対応の別モードを検討)。
    useEffect(() => {
        let cancelled = false
        Promise.all(buckets.map(b =>
            api.tagAssignments({ connectionId, bucket: b.name, kind: 'bucket', paths: [''] }).then(m => [b.name, m[''] ?? []] as const),
        )).then(entries => {
            if (!cancelled) setBucketTags(Object.fromEntries(entries))
        }).catch(() => {})
        return () => { cancelled = true }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [connectionId, buckets.map(b => b.name).join(' ')])

    const handleTagsChange = useCallback((bucketName: string, tagIds: string[]) => {
        setBucketTags(prev => ({ ...prev, [bucketName]: tagIds }))
    }, [])

    // 使用中を切り替えると、行が別の表へ移ってチェックボックスが作り直され、フォーカスが
    // body へ落ちる。チェックボックスにフォーカスがあったときは、移った先の同じバケットのものへ戻す。
    // 失敗して元の表へ戻すときに、ほかへ移ったフォーカスを奪わないよう、チェックボックスにあったときだけにする。
    const moveBucketBetweenSections = (nextFavorites: Set<string>, bucketName: string) => {
        const checkboxId = inUseCheckboxId(bucketName)
        const hadFocus = document.activeElement?.id === checkboxId
        flushSync(() => setLoadedFavorites(nextFavorites))
        if (hadFocus) document.getElementById(checkboxId)?.focus()
    }

    const toggleFavorite = async (name: string) => {
        const isFav = favorites.has(name)
        const next = new Set(favorites)
        if (isFav) next.delete(name)
        else next.add(name)
        moveBucketBetweenSections(next, name)
        try {
            if (isFav) await api.removeFavorite(connectionId, name)
            else await api.addFavorite(connectionId, name)
        } catch (cause) {
            moveBucketBetweenSections(favorites, name)
            setLoadError({connectionId, failure: toListingFailure(cause)})
        }
    }

    // 1 パス分割: filter を 2 回回すより 1 ループで dispatch する。
    // バケット数は通常少ないので実害は小さいが、規約として揃える。
    const favoriteRows: BucketRow[] = []
    const otherRows: BucketRow[] = []
    for (const b of buckets) {
        (favorites.has(b.name) ? favoriteRows : otherRows).push(b)
    }
    const hasBucketsInUse = favoriteRows.length > 0
    // 使用中を入れることも外すこともできない人には、上の表の見出しの下に、見るだけであることを書く。
    // 灰色のチェックボックスだけでは、壊れているのか許されていないのかが分からない。
    const inUseViewOnly = !canAddToInUse && !canRemoveFromInUse

    // タグ検索は ?view=tags で表現する。固定セグメント
    // (/storage/:connectionId/tags) にすると "tags" という名前のバケットが
    // 開けなくなるため — S3 のバケット名として普通にあり得る。
    // 無効にした機能は URL を直に開かれても一覧へ倒す。
    if (searchParams.get('view') === 'tags' && tagsEnabled) {
        return (
            <section>
                {/* バケット画面と同じ見出し (パンくず / h1 / 接続先の切り替え・コピー・上へ)。 */}
                <ViewBreadcrumb connectionId={connectionId} label={translate('storageIndex.searchTags')} href={`${indexHref}?view=tags`}/>
                <TagSearchView connectionId={connectionId}/>
            </section>
        )
    }

    const bucketRow = (inUse: boolean) => (b: BucketRow, navigation: RowNavigationProps) => (
        <BucketTableRow
            key={b.name}
            connectionId={connectionId}
            bucket={b}
            inUse={inUse}
            onToggle={() => toggleFavorite(b.name)}
            canToggleInUse={inUse ? canRemoveFromInUse : canAddToInUse}
            allTags={allTags}
            tagIds={bucketTags[b.name] ?? []}
            onTagsChange={handleTagsChange}
            tagsEnabled={tagsEnabled}
            canEditTagAssignments={canEditTagAssignments}
            {...navigation}
        />
    )

    return (
        <section className="storage-index">
            <header className="page-header">
                <div>
                    <h1>{translate('section.storage')}</h1>
                </div>
                {/* 右側の操作をひとまとめにして右寄せする。狭い画面では見出しの下へ回る。 */}
                <div className="page-actions">
                    {/* 再読み込みの最中も、表示中の一覧を残したまま「更新中」を出す。出さないと押しても
                        何も変わらず、効いたか分からないまま連打されてしまう。 */}
                    <CacheBanner
                        fetchedAt={bucketList?.cache ? new Date(bucketList.cache.fetchedAt) : null}
                        revalidating={revalidating || refreshingBuckets}
                        onRefresh={forceRefresh}
                        compact
                    />
                    <ConnectionSwitcher/>
                </div>
            </header>

            {!failedWithoutBuckets && (
                <>
                    {/* 探す手段 (README 全文検索・S3 パスで移動)。広い画面では横に並べる。 */}
                    <div className="storage-index-finders">
                        <ReadmeSearchPanel connectionId={connectionId}/>
                        <S3PathPanel connectionId={connectionId}/>
                    </div>
                    {/* タグ検索は別ビューへのリンクにする。畳んだパネルとして
                        ここに積むと、README 検索・S3 パス貼付と合わせて一覧の前が混み合う。 */}
                    {(capacityMeasurable || tagsEnabled) && (
                        <nav className="storage-index-links">
                            {capacityMeasurable && (
                                <Link to="?view=capacity">
                                    <Gauge size={14} aria-hidden="true"/>
                                    {translate('storageIndex.viewBucketCapacityMetrics')}</Link>
                            )}
                            {tagsEnabled && (
                                <Link to="?view=tags">
                                    <Tags size={14} aria-hidden="true"/>
                                    {translate('storageIndex.searchTags')}</Link>
                            )}
                        </nav>
                    )}
                </>
            )}

            {/* キーが通らない・接続先が許されないときは、再読み込みでは直らないので、直す場所 (接続設定) を添える。
                S3 に届かないなど送り直せば直りうる失敗で一覧が無いときは、再試行を置く。 */}
            {failure && (isLocationUnavailable(failure)
                ? <StorageLocationUnavailable connectionId={connectionId} failure={failure}/>
                : (
                    <ErrorNotice
                        message={localizeMessage(failure.message)}
                        retry={failedWithoutBuckets && isRetryable(failure) ? forceRefresh : undefined}
                        retryLabel={translate('common.retry')}
                    />
                ))}
            {loading && buckets.length === 0 && (
                <p className="state-message">{translate('common.loading')}</p>
            )}
            {!loading && !failure && buckets.length === 0 && (
                <p className="state-message">{translate('common.noBucketsFound')}</p>
            )}

            {hasBucketsInUse && (
                <BucketSection
                    title={translate('storageIndex.bucketsInUse')}
                    viewOnly={inUseViewOnly}
                    buckets={favoriteRows}
                    renderRow={bucketRow(true)}
                />
            )}

            {/* 使用中が 0 件のときに「その他の」と書くと、何に対するその他か分からない。
                そのときは「バケット」とし、チェックすると上にまとまることと、チェックが全員で共有されることを添える。 */}
            {otherRows.length > 0 && (
                <BucketSection
                    title={translate(hasBucketsInUse ? 'storageIndex.otherBuckets' : 'storageIndex.buckets')}
                    note={hasBucketsInUse ? undefined : translate('storageIndex.checkInUseToGroupBucketsAtTheTop')}
                    viewOnly={inUseViewOnly && !hasBucketsInUse}
                    buckets={otherRows}
                    renderRow={bucketRow(false)}
                />
            )}
        </section>
    )
}

/**
 * バケットの表 1 つ分 (見出し + 共通の表)。使っているもの・その他で 2 つ並ぶ。
 * キーボードでは表ごとに 1 つの Tab の止まり先で、↑↓ Home End で行を移り、Enter でバケットを開く
 * (ディレクトリの一覧と同じ)。Tab で止まるのは今の行と、その行の使用中のチェックと「⋯」だけ。
 */
function BucketSection({title, note, viewOnly = false, buckets, renderRow}: {
    title: string
    note?: string
    /** 使用中を変えられないことを見出しの下に書くか。並ぶ表のうち上のものにだけ書く。 */
    viewOnly?: boolean
    buckets: BucketRow[]
    renderRow: (bucket: BucketRow, navigation: RowNavigationProps) => ReactNode
}) {
  useLocale()
    const {tbodyRef, activeRowId, onRowFocus, moveFocus} = useTableRowNavigation({rowIds: buckets.map(b => b.name)})
    const onNavigationKey = useCallback((event: KeyboardEvent<HTMLTableRowElement>) => moveFocus(event) !== null, [moveFocus])
    return (
        <section className="bucket-section">
            <div className="section-heading">
                <h2>{title}</h2>
            </div>
            {note && <p className="muted bucket-section-note">{note}</p>}
            {viewOnly && <ViewOnlyNote permission="favorites:write"/>}
            <div className="table-scroll">
                <table className="bucket-table">
                    <thead>
                    <tr>
                        {/* 行を選ぶチェックに見えないよう、何のチェックかを見出しに出す。 */}
                        <th scope="col" className="bucket-col-use">{translate('storageIndex.inUse')}</th>
                        <th scope="col">{translate('common.bucket')}</th>
                        <th scope="col" className="bucket-col-date">{translate('storageIndex.createdAt')}</th>
                        <th scope="col" className="bucket-col-actions"><span className="sr-only">{translate('common.actions')}</span></th>
                    </tr>
                    </thead>
                    <tbody ref={tbodyRef}>
                        {buckets.map(b => renderRow(b, {active: b.name === activeRowId, onRowFocus, onNavigationKey}))}
                    </tbody>
                </table>
            </div>
        </section>
    )
}

/** 使用中のチェックボックスの id。表を移ったあとにフォーカスを戻す先を探すのにも使う。 */
function inUseCheckboxId(bucketName: string): string {
    return `use-${bucketName}`
}

// 行の中で、それ自身の操作を持つもの (とその列)。ここを押したときは行を開かない。
// チェックボックスや操作のメニューを押し損ねたときにバケットへ入ってしまわないよう、列ごと外す。
const ROW_CONTROLS = 'a, button, input, label, .bucket-col-use, .bucket-col-actions'

function BucketTableRow({
                            connectionId, bucket, inUse, onToggle, canToggleInUse, allTags, tagIds, onTagsChange,
                            tagsEnabled, canEditTagAssignments, active, onRowFocus, onNavigationKey,
                        }: RowNavigationProps & {
    connectionId: string; bucket: BucketRow; inUse: boolean; onToggle: () => void
    /** 今の状態から使用中を切り替える権限があるか。無ければチェックボックスを無効にする。 */
    canToggleInUse: boolean
    allTags: Tag[]; tagIds: string[]; onTagsChange: (bucketName: string, tagIds: string[]) => void
    tagsEnabled: boolean
    canEditTagAssignments: boolean
}) {
  useLocale()
    const navigate = useNavigate()
    const [pickerOpen, setPickerOpen] = useState(false)
    const checkboxId = inUseCheckboxId(bucket.name)
    const tags = tagsEnabled ? allTags.filter(t => tagIds.includes(t.id)) : []
    // バケット直下を指す URL。パンくず (prefix='') と同じ形に揃えるので
    // S3 URL は末尾スラッシュ付き `s3://<bucket>/` になる。
    const bucketHref = `/storage/${encodeURIComponent(connectionId)}/${encodeURIComponent(bucket.name)}/`
    const showsTagPicker = tagsEnabled && canEditTagAssignments
    const items = useLocalizedMemo<MenuItem[]>(() => [
        ...(showsTagPicker
            ? [{kind: 'action' as const, label: translate('tagPicker.assignTags'), onSelect: () => setPickerOpen(true)}]
            : []),
        urlCopyItem({label: translate('common.copyWebUrl'), url: absoluteUrl(bucketHref)}),
        {kind: 'copy', label: translate('common.copyS3Url'), value: `s3://${bucket.name}/`},
    ], [bucketHref, bucket.name, showsTagPicker])
    const inUseTitle = !canToggleInUse
        ? translate('permissionNotice.required', {value0: translateInternalPermission(inUse ? 'favorites:delete' : 'favorites:write')})
        : translate(inUse ? 'storageIndex.removeFromBucketsInUse' : 'storageIndex.addToBucketsInUse')

    // 行のどこを押してもバケットへ入れるようにする (名前の文字列だけが当たり判定だと
    // 狭くて押しづらい)。名前の列は <a> の当たり判定を列全体へ広げ (after:inset-0)、
    // 中クリックや「新しいタブで開く」が効く本物のリンクのまま保つ。ほかの列 (作成日)
    // はここで拾う。チェックボックスと操作のメニューはそれぞれの操作のまま。
    const openFromRow = (event: MouseEvent<HTMLTableRowElement>) => {
        if ((event.target as Element).closest(ROW_CONTROLS)) return
        navigate(bucketHref)
    }
    const onKeyDown = (event: KeyboardEvent<HTMLTableRowElement>) => {
        if (!isOwnRowKey(event) || onNavigationKey(event) || event.key !== 'Enter') return
        event.preventDefault()
        navigate(bucketHref)
    }
    const tabIndex = active ? 0 : -1

    return (
        <>
            <tr
                className="bucket-row"
                tabIndex={tabIndex}
                onClick={openFromRow}
                onFocus={() => onRowFocus(bucket.name)}
                onKeyDown={onKeyDown}
            >
                <td className="bucket-col-use">
                    <label
                        className="bucket-use"
                        htmlFor={checkboxId}
                        title={inUseTitle}
                    >
                        <input
                            id={checkboxId}
                            type="checkbox"
                            tabIndex={tabIndex}
                            disabled={!canToggleInUse}
                            checked={inUse}
                            onChange={onToggle}
                            aria-label={translate(inUse ? 'storageIndex.removeBucketFromBucketsInUse' : 'storageIndex.addBucketToBucketsInUse', { value0: bucket.name })}
                        />
                    </label>
                </td>
                <td className="bucket-col-name">
                    <div className="bucket-name">
                        {/* キーボードでは行で Enter を押して開くので、リンクは Tab で止めない。 */}
                        <Link to={bucketHref} tabIndex={-1}>
                            {bucket.name}
                        </Link>
                        {tags.length > 0 && (
                            <span className="badge-group">
                                {tags.map(t => <TagBadge key={t.id} tag={t}/>)}
                            </span>
                        )}
                    </div>
                </td>
                <td className="bucket-col-date mono">{bucket.creationDate ? fmtDateTime(bucket.creationDate) : ''}</td>
                <td className="bucket-col-actions">
                    <ActionMenu
                        items={items}
                        ariaLabel={translate('actionMenu.actionsFor', {value0: bucket.name})}
                        tabIndex={tabIndex}
                    />
                </td>
            </tr>
            {/* 表の外 (body) に出す: <tbody> の中に <div> を作らず、ダイアログの中の
                クリックで行が開かないようにする。 */}
            {pickerOpen && createPortal(
                <TagPicker
                    connectionId={connectionId} bucket={bucket.name} kind="bucket" path="" label={bucket.name}
                    allTags={allTags} assignedTagIds={tagIds}
                    onChange={next => onTagsChange(bucket.name, next)}
                    onClose={() => setPickerOpen(false)}
                />,
                document.body,
            )}
        </>
    )
}
