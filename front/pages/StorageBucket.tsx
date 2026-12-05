import { useCallback } from 'react'
import { Link, Navigate, useParams, useSearchParams } from 'react-router-dom'
import { Gauge } from 'lucide-react'
import { Breadcrumb } from '../components/Breadcrumb'
import { StorageBrowser } from '../components/StorageBrowser'
import { ReadmeView } from '../components/ReadmeView'
import { PreviewDrawer, type PreviewFileNavigation } from '../components/PreviewDrawer'
import { StorageLocationUnavailable } from '../components/storage/StorageLocationUnavailable'
import { isRetryable } from '../components/storage/listingFailure'
import type { LocationListing } from '../components/storage/locationListing'
import type { SelectFileOptions } from '../components/storage/EntryTable'
import { fileLinkToDirRedirect } from '../lib/route'
import { useDrawerResize } from '../lib/useDrawerResize'
import { useLocationScopedReport } from '../lib/useLocationScopedReport'
import { useConnection } from '../lib/connectionContext'
import { capacityMeasuringNotAllowedReason } from '../lib/capacityMeasuringNotAllowedReason'
import { useLocale } from '../i18n/useLocale'
import { translate } from '../i18n/translate'

interface Props { connectionId: string }

/**
 * ドロワーの前後のボタンの行き先。開いているファイルが一覧に無い (別のページ・絞り込みで隠れた・URL から
 * 直に開いた) ときは前後が決まらないので、ボタンを出さない (undefined)。
 */
function fileNavigationOf({ selected, previewableKeys, open }: {
  selected: string | null
  previewableKeys: readonly string[] | null
  open: (key: string) => void
}): PreviewFileNavigation | undefined {
  const index = selected && previewableKeys ? previewableKeys.indexOf(selected) : -1
  if (!previewableKeys || index < 0) return undefined
  const previous = previewableKeys[index - 1]
  const next = previewableKeys[index + 1]
  return {
    onPrevious: previous !== undefined ? () => open(previous) : undefined,
    onNext: next !== undefined ? () => open(next) : undefined,
  }
}

export default function StorageBucket({ connectionId }: Props) {
  useLocale()
  const params = useParams<{ bucket: string; '*': string }>()
  const bucket = decodeURIComponent(params.bucket ?? '')
  const prefix = params['*'] ?? ''
  // 開いている場所。README と一覧はこれを key にして、移動したら取得・検索語・絞り込みをまとめて捨てる。
  // 検索語やタグの絞り込みを持ち越すと、移動先に一致する行が無いだけなのに空のディレクトリに見える。
  const locationKey = JSON.stringify([connectionId, bucket, prefix])

  // 一覧から知らされた、この場所について分かったこと。別の場所へ移ったら捨てる (古い案内を出さない)。
  const [listing, reportLocationListing] = useLocationScopedReport<LocationListing>(locationKey)
  // 一覧に並んでいる、プレビューで見せられるファイルの並び。ドロワーの前後のボタンの行き先にする。
  const [previewableKeys, reportPreviewableKeys] = useLocationScopedReport<readonly string[]>(locationKey)
  // この場所を開けない失敗 (バケットが無い、キーが通らないなど) なら、README・検索・一覧をまとめて
  // 1 つの案内に置き換える。どれも同じ理由で失敗するので、同じ文を何度も並べない。
  const locationFailure = listing?.kind === 'unavailable' ? listing.failure : null
  // 一覧の 1 ページ目が S3 の停止など再試行で直りうる理由で読めない間は、README を出さない。README も
  // 同じ理由で失敗し、一覧の再試行つきのエラーと同じ文が 2 つ並ぶ。一覧の再試行で読めたら README も読み直す。
  // 一覧だけが止められている (4xx) なら README は読めるので残す。
  const listingFailed = listing?.kind === 'failed' && isRetryable(listing.failure)
  // S3 では空のディレクトリと存在しないパスを区別できない。オブジェクトが無い場所では README を作らせない
  // (打ち間違えた URL に README を作らないため)。一覧を読み終えるまでは分からないので undefined。
  const directoryIsEmpty = listing?.kind === 'listed' ? listing.isEmpty : undefined
  // 容量を計測できない接続では、容量メトリクスへの導線を出さない (StorageIndex と同じ判断)。
  const capacityMeasurable = capacityMeasuringNotAllowedReason(useConnection()) === null

  // 選択中ファイルは URL の ?preview=<key> で表現する。tar アーカイブを開いている
  // ときは、その中のどのエントリを開いているかを &entry=<エントリ名> で足す。
  // 直リンク (deep-link) で復元可能、選択するたびに URL も更新するので
  // ブラウザの戻る/進むも自然に効く。
  const [searchParams, setSearchParams] = useSearchParams()
  // URLSearchParams.get は値なしキー (?preview= / ?entry=) に null ではなく '' を返す。
  // 空文字列は「無し」として扱う — そのまま流すと、名前が空のエントリでモーダルが
  // 開き、?entry= への無駄なリクエストまで走る (URL の貼り付け損ねで実際に起きる)。
  const selected = searchParams.get('preview') || null
  const selectedEntry = searchParams.get('entry') || null

  // 行を押して開くときは履歴を積み、戻るで閉じられるようにする。↑↓ や前後のボタンで隣のファイルへ
  // 移るときは replace にする。積むと、順に聞いていったあとに戻るを移った回数だけ押すことになる。
  const setSelected = useCallback((key: string | null, { replace = false }: SelectFileOptions = {}) => {
    setSearchParams(
      prev => {
        const next = new URLSearchParams(prev)
        if (key === null) next.delete('preview')
        else next.set('preview', key)
        // entry は「今開いている tar の中のエントリ」を指す。preview を差し替える /
        // 閉じるときは必ず捨てる — 残すと無関係なファイルに ?entry= がぶら下がり、
        // 次にその tar を開いた瞬間に身に覚えのないモーダルが開く。
        next.delete('entry')
        return next
      },
      { replace },
    )
  }, [setSearchParams])
  const fileNavigation = fileNavigationOf({ selected, previewableKeys, open: key => setSelected(key, { replace: true }) })

  // entry だけを出し入れする (preview は保持)。tar の中でエントリを開閉するのに使い、
  // push なので「開く = 履歴 1 段」「戻る = モーダルが閉じる」が自然に成立する。
  const setSelectedEntry = useCallback((entryPath: string | null) => {
    setSearchParams(
      prev => {
        const next = new URLSearchParams(prev)
        if (entryPath === null) next.delete('entry')
        else next.set('entry', entryPath)
        return next
      },
      { replace: false },
    )
  }, [setSearchParams])

  // preview drawer の幅をリサイズ可能にする (一覧とドロワーが横に並ぶ 900px 以上だけ。CSS 側で gate)。
  const { containerRef, onResizeStart, onResizeKeyDown, resetWidth, widthCustomized } =
    useDrawerResize(selected != null)

  // ファイル直リンク (末尾が `/` でない URL) なら、親ディレクトリのリスト +
  // `?preview=<key>` にリダイレクトする。README に貼った Markdown リンクや
  // 別アプリで生成された URL から「ファイルそのものに飛んできた」ケースで、
  // 親の並びを開きつつ preview drawer をそのファイルに合わせて開いた状態に揃える。
  // ディレクトリ判定は trailing slash 単純判定 — S3 慣習に沿うので確実。
  // (フックは全て上で無条件に呼んでから分岐する — rules-of-hooks 遵守。)
  if (prefix !== '' && !prefix.endsWith('/')) {
    return <Navigate to={fileLinkToDirRedirect(connectionId, bucket, prefix)} replace />
  }

  return (
    <section className="storage-bucket">
      {/* 見出し: パンくず (接続先 › バケット › 親のフォルダ…)、今いるフォルダの名前、
          右に接続先の切り替え・URL のコピー・上の階層へ。バケットの直下では
          容量メトリクスへの導線を補足に添える。 */}
      <Breadcrumb
        connectionId={connectionId}
        bucket={bucket}
        prefix={prefix}
        description={prefix === '' && !locationFailure && capacityMeasurable && (
          <Link
            className="storage-header-link"
            to={`/storage/${encodeURIComponent(connectionId)}/?view=capacity&bucket=${encodeURIComponent(bucket)}`}
          >
            <Gauge size={14} aria-hidden="true" />
            {translate('storageBucket.viewBucketCapacityMetrics')}</Link>
        )}
      />
      {locationFailure ? (
        <StorageLocationUnavailable connectionId={connectionId} failure={locationFailure} />
      ) : (
        <>
          {/* README はリスト幅に依存させない (常に full width)。 */}
          {!listingFailed && (
            <ReadmeView
              key={locationKey}
              connectionId={connectionId}
              bucket={bucket}
              prefix={prefix}
              directoryIsEmpty={directoryIsEmpty}
            />
          )}
          {/* リスト + preview drawer を横並び。drawer 幅は drawer 左端のハンドルで
              リサイズでき、広げるとリストを圧縮せず上に重なる (useDrawerResize)。
              ハンドルは drawer 内に置き、その高さに収める。README には影響しない。 */}
          <div className="storage-list" ref={containerRef}>
            <StorageBrowser
              key={locationKey}
              connectionId={connectionId}
              bucket={bucket}
              prefix={prefix}
              onSelectFile={setSelected}
              selectedKey={selected}
              onLocationListing={reportLocationListing}
              onPreviewableKeys={reportPreviewableKeys}
            />
            <PreviewDrawer
              connectionId={connectionId}
              bucket={bucket}
              k={selected}
              entry={selectedEntry}
              onEntryChange={setSelectedEntry}
              onClose={() => setSelected(null)}
              onResizeStart={onResizeStart}
              onResizeKeyDown={onResizeKeyDown}
              onResetWidth={resetWidth}
              widthCustomized={widthCustomized}
              fileNavigation={fileNavigation}
            />
          </div>
        </>
      )}
    </section>
  )
}
