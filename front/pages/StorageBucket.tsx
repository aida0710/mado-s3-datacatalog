import { useCallback, useState } from 'react'
import { Link, Navigate, useParams, useSearchParams } from 'react-router-dom'
import { Gauge } from 'lucide-react'
import { Breadcrumb } from '../components/Breadcrumb'
import { StorageBrowser } from '../components/StorageBrowser'
import { ReadmeView } from '../components/ReadmeView'
import { PreviewDrawer } from '../components/PreviewDrawer'
import { StorageLocationUnavailable } from '../components/storage/StorageLocationUnavailable'
import { isRetryable } from '../components/storage/listingFailure'
import type { LocationListing } from '../components/storage/locationListing'
import { fileLinkToDirRedirect } from '../lib/route'
import { useDrawerResize } from '../lib/useDrawerResize'
import { useLocale } from '../i18n/useLocale'
import { translate } from '../i18n/translate'

interface Props { connectionId: string }

export default function StorageBucket({ connectionId }: Props) {
  useLocale()
  const params = useParams<{ bucket: string; '*': string }>()
  const bucket = decodeURIComponent(params.bucket ?? '')
  const prefix = params['*'] ?? ''
  // 開いている場所。README と一覧はこれを key にして、移動したら取得・検索語・絞り込みをまとめて捨てる。
  // 検索語やタグの絞り込みを持ち越すと、移動先に一致する行が無いだけなのに空のディレクトリに見える。
  const locationKey = JSON.stringify([connectionId, bucket, prefix])

  // 一覧から知らされた、この場所について分かったこと。場所ごとに持ち、別の場所へ移ったら捨てる。
  // 残すと、元の場所へ戻ったときに取り直さず古い案内を出し、移った先では README の作成を誤って隠す。
  const [reportedListing, setReportedListing] = useState<{ locationKey: string; listing: LocationListing } | null>(null)
  if (reportedListing && reportedListing.locationKey !== locationKey) setReportedListing(null)
  const listing = reportedListing?.locationKey === locationKey ? reportedListing.listing : null
  const reportLocationListing = useCallback(
    (next: LocationListing) => setReportedListing({ locationKey, listing: next }),
    [locationKey],
  )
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

  const setSelected = useCallback((key: string | null) => {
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
      { replace: false },
    )
  }, [setSearchParams])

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
        description={prefix === '' && !locationFailure && (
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
            />
          </div>
        </>
      )}
    </section>
  )
}
