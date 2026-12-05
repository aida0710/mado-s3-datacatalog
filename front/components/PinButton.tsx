import { Pin } from 'lucide-react'
import { focusableDisabledProps } from '../lib/focusableDisabled'
import { usePinnedPreviews } from '../lib/pinnedPreviews'
import { previewItemId, type PreviewItemTarget } from '../lib/previewItemId'
import { useLocale } from '../i18n/useLocale'
import { translate } from '../i18n/translate'

/**
 * プレビューを画面下のドックに留めるボタン。ドロワーの帯と、tar の中のファイルのダイアログに置く。
 * 留めたカードはドロワーやダイアログの後ろのドックに出て見えにくいので、留めた後はボタンの側で
 * 押せない「済み」の表示にする (外すのはドックのカードで行う)。押せなくなってもフォーカスは残す。
 */
export function PinButton({ target }: { target: PreviewItemTarget }) {
  useLocale()
  const { pins, addPin } = usePinnedPreviews()
  const pinned = pins.some(pin => pin.id === previewItemId(target))
  const label = pinned ? translate('previewDrawer.pinned') : translate('common.pin')
  return (
    <button
      type="button"
      className="icon-button"
      {...focusableDisabledProps({ disabled: pinned, onClick: () => addPin(target) })}
      data-added={pinned ? 'true' : undefined}
      aria-label={label}
      title={label}
    >
      <Pin size={16} fill={pinned ? 'currentColor' : 'none'} aria-hidden="true" />
    </button>
  )
}
