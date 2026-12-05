import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useLocale } from '../../i18n/useLocale'
import { translate } from '../../i18n/translate'
import { TranslatedMessage } from '../../i18n/TranslatedMessage'

interface Props {
  pageIdx: number
  /** 訪問したページを読むときに渡した cursor。1 ページ目は undefined。 */
  history: readonly (string | undefined)[]
  hasNext: boolean
  cursorStuck: boolean
  loading: boolean
  /** 表示中のページの最初の行が、ディレクトリの先頭から何件目か。 */
  firstEntryNumber: number
  /** 表示中のページの件数。 */
  pageEntryCount: number
  /** タグの絞り込みのあとに残った件数。絞り込んでいなければ pageEntryCount と同じ。 */
  shownEntryCount: number
  onPrev: () => void
  onNext: () => void
  onGoto: (idx: number) => void
}

// 表の下の帯 (.table-footer): 左に何件目から何件目か、右に 前 / 訪問済みのページ番号 / 次。
// 再読み込みは表の上の CacheBanner が持つ (取得時刻と同じ場所に集約)。
// S3 は前方向 cursor しか返さないので任意ページジャンプは「訪問済み」のみ。
// S3 は総数を返さないので、ディレクトリ全体の件数に見えないよう、このページが何件目から
// 何件目かと、続きがあるかを書く。
export function Pager({
  pageIdx, history, hasNext, cursorStuck, loading,
  firstEntryNumber, pageEntryCount, shownEntryCount, onPrev, onNext, onGoto,
}: Props) {
  useLocale()
  return (
    <>
      <div className="table-footer storage-pager">
        <span className="storage-pager-summary">{pagerSummary({ loading, firstEntryNumber, pageEntryCount, shownEntryCount, hasNext })}</span>
        <nav className="storage-pager-nav" aria-label={translate('pager.pagination')}>
          <button
            type="button"
            className="icon-button"
            onClick={onPrev}
            disabled={pageIdx === 0 || loading}
            aria-label={translate('common.previousPage')}
            title={translate('common.previousPage')}
          >
            <ChevronLeft size={16} aria-hidden="true" />
          </button>

          {history.map((_cursor, i) => {
            const current = i === pageIdx
            // history は後ろに足すだけで並べ替えないので、位置をそのままキーにできる。
            return (
              <button
                key={i}
                type="button"
                className="storage-pager-page"
                onClick={() => onGoto(i)}
                disabled={loading || current}
                aria-current={current ? 'page' : undefined}
              >
                {i + 1}
              </button>
            )
          })}

          <button
            type="button"
            className="icon-button"
            onClick={onNext}
            disabled={!hasNext || loading}
            aria-label={translate('common.nextPage')}
            title={translate('common.nextPage')}
          >
            <ChevronRight size={16} aria-hidden="true" />
          </button>
        </nav>
      </div>

      {/* server が IsTruncated=true なのに cursor を進めずに返してきた場合の案内。
          よくある原因は ListObjects v2 を理解しないサーバ
          (V1 only の S3 互換実装) で、設定 → 接続 →
          ListObjects API バージョンを v1 に切り替えると直る。 */}
      {cursorStuck && (
        <p className="notice warning">
          <span>
            <TranslatedMessage
              message="pager.cursorStuck"
              values={{ value0: <strong>{translate('common.listObjectsApiVersion')}</strong>, value1: <span className="mono">v1</span> }}
            />
          </span>
        </p>
      )}
    </>
  )
}

// 読み込み中は前のページの件数を出さない。空のときは表の中の文が理由を書くので、ここには何も出さない。
function pagerSummary({ loading, firstEntryNumber, pageEntryCount, shownEntryCount, hasNext }: {
  loading: boolean
  firstEntryNumber: number
  pageEntryCount: number
  shownEntryCount: number
  hasNext: boolean
}): string {
  if (loading) return translate('common.loading')
  if (pageEntryCount === 0) return ''
  const range = { value0: firstEntryNumber, value1: firstEntryNumber + pageEntryCount - 1 }
  const summary = shownEntryCount < pageEntryCount
    ? translate('pager.shownOfEntryRange', { ...range, value2: shownEntryCount })
    : translate('pager.entryRange', range)
  return hasNext ? summary + translate('pager.moreOnNextPage') : summary
}
