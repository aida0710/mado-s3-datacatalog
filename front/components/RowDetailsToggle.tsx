import { ChevronDown, ChevronUp } from 'lucide-react'
import { useLocale } from '../i18n/useLocale'
import { translate } from '../i18n/translate'

/** 表の右端の、行の下に詳細を開くボタン。 */
export function RowDetailsToggle({ open, controls, onToggle }: { open: boolean; controls: string; onToggle: () => void }) {
  useLocale()
  const label = open ? translate('common.hideDetails') : translate('common.showDetails')
  return (
    <button
      type="button"
      className="icon-button"
      aria-expanded={open}
      aria-controls={controls}
      aria-label={label}
      title={label}
      onClick={onToggle}
    >
      {open ? <ChevronUp size={18} aria-hidden="true" /> : <ChevronDown size={18} aria-hidden="true" />}
    </button>
  )
}
