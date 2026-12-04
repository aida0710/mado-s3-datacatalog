import { useLocale } from '../../i18n/useLocale'
import { translate } from '../../i18n/translate'

/** 一覧に行が無い理由。理由ごとに、データが無いのか、探し方で見えないだけなのかを伝える。 */
export type EmptyListingReason =
  | { kind: 'filteredByTag'; hiddenCount: number }
  | { kind: 'noPrefixMatch'; query: string }
  | { kind: 'noRecursivePathMatch'; query: string }
  | { kind: 'nothingUnderDirectory' }
  | { kind: 'emptyBucket' }
  | { kind: 'noObjectsAtPath' }

interface Props {
  reason: EmptyListingReason
  onClearTagFilter: () => void
}

export function ListingEmptyMessage({ reason, onClearTagFilter }: Props) {
  useLocale()
  return (
    <p className="state-message entry-empty">
      <span>{emptyListingText(reason)}</span>
      {reason.kind === 'filteredByTag' && (
        <button type="button" className="button small" onClick={onClearTagFilter}>{translate('common.clear')}</button>
      )}
    </p>
  )
}

function emptyListingText(reason: EmptyListingReason): string {
  switch (reason.kind) {
    case 'filteredByTag':
      return translate('listingEmptyMessage.noRowsMatchTagFilter', { value0: reason.hiddenCount })
    case 'noPrefixMatch':
      return translate('listingEmptyMessage.noNamesStartWith', { value0: reason.query })
    case 'noRecursivePathMatch':
      return translate('listingEmptyMessage.noPathsStartWith', { value0: reason.query })
    case 'nothingUnderDirectory':
      return translate('listingEmptyMessage.noEntriesUnderThisDirectory')
    case 'emptyBucket':
      return translate('listingEmptyMessage.thisBucketIsEmpty')
    case 'noObjectsAtPath':
      return translate('listingEmptyMessage.noObjectsAtThisPath')
  }
}
