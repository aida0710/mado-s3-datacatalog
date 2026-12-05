import { ChevronLeft, ChevronRight } from 'lucide-react'
import { narrowerThan } from '@mado/design-system/layout'
import { useMediaQuery } from '@mado/design-system/react'
import { focusableDisabledProps } from '../../lib/focusableDisabled'
import { condensedPageSlots } from './condensedPageSlots'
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

// 今のページの前後に出すページ番号の数 (condensedPageSlots)。900px 未満はボタンが --tap-target (40px) になり、
// 640px 未満の幅では前後の番号まで出すと 1 行に収まらないので出さない。
const PAGE_NEIGHBORS = 1
const PAGE_NEIGHBORS_ON_PHONE = 0

// 表の下の帯 (.table-footer): 左に何件目から何件目か、右に 前 / 訪問済みのページ番号 / 次。
// 番号は、訪問したページが増えても 1 行に収まるよう「1 … 6 7 8 … 13」と縮める。
// 再読み込みは表の上の CacheBanner が持つ (取得時刻と同じ場所に集約)。
// S3 は前方向 cursor しか返さないので任意ページジャンプは「訪問済み」のみ。
// S3 は総数を返さないので、ディレクトリ全体の件数に見えないよう、このページが何件目から
// 何件目かと、続きがあるかを書く。
// 押せない間 (読み込み中・今のページ・端のページ) もボタンにフォーカスを残す (focusableDisabledProps)。
// Enter を続けて押してページを送れるようにするため。
export function Pager({
  pageIdx, history, hasNext, cursorStuck, loading,
  firstEntryNumber, pageEntryCount, shownEntryCount, onPrev, onNext, onGoto,
}: Props) {
  useLocale()
  const phone = useMediaQuery(narrowerThan('sm'))
  const pageSlots = condensedPageSlots({
    current: pageIdx,
    count: history.length,
    neighbors: phone ? PAGE_NEIGHBORS_ON_PHONE : PAGE_NEIGHBORS,
  })
  return (
    <>
      <div className="table-footer storage-pager">
        <span className="storage-pager-summary">{pagerSummary({ loading, firstEntryNumber, pageEntryCount, shownEntryCount, hasNext })}</span>
        <nav className="storage-pager-nav" aria-label={translate('pager.pagination')}>
          <PageStepButton step="previous" onClick={onPrev} disabled={pageIdx === 0 || loading} />

          {pageSlots.map((slot, slotIndex) => {
            // 省いた番号の印は押せないので、読み上げでは飛ばす (前後の番号で、どこが省かれたかは分かる)。
            if (slot === 'gap') return <span key={`gap-${slotIndex}`} className="storage-pager-gap" aria-hidden="true">…</span>
            const current = slot === pageIdx
            // history は後ろに足すだけで並べ替えないので、位置をそのままキーにできる。
            return (
              <button
                key={slot}
                type="button"
                className="storage-pager-page"
                {...focusableDisabledProps({ disabled: loading || current, onClick: () => onGoto(slot) })}
                aria-current={current ? 'page' : undefined}
              >
                {slot + 1}
              </button>
            )
          })}

          <PageStepButton step="next" onClick={onNext} disabled={!hasNext || loading} />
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

/**
 * 表の上 (取得時刻の帯の右端) に置く、何件目かと前へ・次へ。100 行の表の下まで送らずにページを移れるようにする。
 * 訪問済みのページの番号は表の下のページャだけに出す。
 */
export function TopPager({ pageIdx, hasNext, loading, firstEntryNumber, pageEntryCount, onPrev, onNext }: {
  pageIdx: number
  hasNext: boolean
  loading: boolean
  firstEntryNumber: number
  pageEntryCount: number
  onPrev: () => void
  onNext: () => void
}) {
  useLocale()
  return (
    <span className="storage-top-pager">
      {!loading && pageEntryCount > 0 && (
        <span className="storage-top-pager-range">
          {translate('pager.entryRange', { value0: firstEntryNumber, value1: firstEntryNumber + pageEntryCount - 1 })}
        </span>
      )}
      {/* 取得時刻の帯は <p> なので、<nav> を置けない。span に group の役割を付ける。 */}
      <span className="storage-pager-nav" role="group" aria-label={translate('pager.pagination')}>
        <PageStepButton step="previous" onClick={onPrev} disabled={pageIdx === 0 || loading} />
        <PageStepButton step="next" onClick={onNext} disabled={!hasNext || loading} />
      </span>
    </span>
  )
}

/** 前のページ・次のページへ移るボタン。表の上と下のページャで同じものを使う。 */
function PageStepButton({ step, onClick, disabled }: { step: 'previous' | 'next'; onClick: () => void; disabled: boolean }) {
  const label = step === 'previous' ? translate('common.previousPage') : translate('common.nextPage')
  const Icon = step === 'previous' ? ChevronLeft : ChevronRight
  return (
    <button type="button" className="icon-button" {...focusableDisabledProps({ disabled, onClick })} aria-label={label} title={label}>
      <Icon size={16} aria-hidden="true" />
    </button>
  )
}
