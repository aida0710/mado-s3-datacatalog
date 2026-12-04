import { isLocationUnavailable, type ListingFailure } from './listingFailure'

/**
 * 開いている場所 (バケット・ディレクトリ) の一覧が、絞り込まずに 1 ページ目を読んだときどうだったか。
 * 一覧の外の部品 (README) をこれで出し分ける。
 * - unavailable: この場所を開けない (バケットが無い・キーが通らないなど)。README も一覧も同じ理由で失敗する
 * - failed: 1 ページ目を読めなかった (S3 が止まっているなど)。再試行で直りうる
 * - listed: 読めた。isEmpty はオブジェクトが 1 つも無いか
 */
export type LocationListing =
  | { kind: 'unavailable'; failure: ListingFailure }
  | { kind: 'failed'; failure: ListingFailure }
  | { kind: 'listed'; isEmpty: boolean }

interface ListingSnapshot {
  failure: ListingFailure | null
  /** 読み込み中か。読み終えるまでは前の答えを変えない。 */
  loading: boolean
  /** 検索・再帰検索をせず、1 ページ目を見ているか。 */
  showsUnfilteredFirstPage: boolean
  /** 表示中のページの行数 (タグの絞り込みの前)。ページがまだ無ければ null。 */
  pageEntryCount: number | null
}

/**
 * 一覧の状態から、この場所について言えることを出す。まだ言えないときは null。
 * 検索や再帰検索の結果は「この場所が空か」の答えにならないので、絞り込まない 1 ページ目だけで決める。
 * 開けない失敗だけは、どの取得で起きても場所の答えにする (ほかの取得も同じ理由で失敗するため)。
 */
export function locationListingOf(snapshot: ListingSnapshot): LocationListing | null {
  const { failure, loading, showsUnfilteredFirstPage, pageEntryCount } = snapshot
  if (failure && isLocationUnavailable(failure)) return { kind: 'unavailable', failure }
  if (loading || !showsUnfilteredFirstPage) return null
  if (pageEntryCount !== null) return { kind: 'listed', isEmpty: pageEntryCount === 0 }
  if (failure) return { kind: 'failed', failure }
  return null
}
