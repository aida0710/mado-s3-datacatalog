import { Check, CircleAlert, Copy } from 'lucide-react'
import { useCopyFeedback } from '../lib/useCopyFeedback'
import { useLocale } from '../i18n/useLocale'
import { translate } from '../i18n/translate'

/**
 * 値を丸ごとコピーするボタン (プレビューの本文、一度だけ表示するトークンなど)。押した後
 * COPY_FEEDBACK_MS の間だけ、名前の代わりに結果 (コピーしました / コピーできませんでした) を出す。
 *
 * iconOnly はアイコンだけのボタンにする (テキストのプレビューの帯)。名前はツールチップと読み上げに移し、
 * 結果はアイコン (✓ / !) とツールチップで出す。
 */
export function CopyButton({ value, label, iconOnly = false }: { value: string; label: string; iconOnly?: boolean }) {
  useLocale()
  const { copied, copy } = useCopyFeedback()
  const result = copied == null ? null : copied ? translate('common.copied') : translate('common.copyFailed')
  if (iconOnly) {
    return (
      <button type="button" className="icon-button" onClick={() => void copy(value)} title={result ?? label} aria-label={label}>
        {copied == null ? <Copy size={16} aria-hidden="true" /> : copied ? <Check size={16} aria-hidden="true" /> : <CircleAlert size={16} aria-hidden="true" />}
      </button>
    )
  }
  return (
    <button type="button" className="button small" onClick={() => void copy(value)} title={label} aria-label={label}>
      {copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
      {result ?? label}
    </button>
  )
}
