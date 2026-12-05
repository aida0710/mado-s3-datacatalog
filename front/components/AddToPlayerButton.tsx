import { ListChecks, ListPlus } from 'lucide-react'
import { focusableDisabledProps } from '../lib/focusableDisabled'
import { basename } from '../lib/format'
import { usePlayerDeck } from '../lib/playerDeck'
import { previewItemId, type PreviewItemTarget } from '../lib/previewItemId'
import { useLocale } from '../i18n/useLocale'
import { translate } from '../i18n/translate'

/**
 * 音声を同期プレイヤーへ積むボタン。プレビューの帯に置き、聞いてすぐ比べに回せるようにする。
 * 積んだ後はピン留めのボタンと同じく、押せない「済み」の表示にする (外すのはプレイヤーの行で行う)。
 * 押せなくなってもフォーカスは残す。シートはフォーカスを中に閉じ込めるので、body へ落ちると Tab で戻れない。
 */
export function AddToPlayerButton({ target }: { target: PreviewItemTarget }) {
  useLocale()
  const { tracks, addTrack } = usePlayerDeck()
  const added = tracks.some(track => track.id === previewItemId(target))
  const label = added ? translate('addToPlayerButton.added') : translate('common.addToPlayer')
  return (
    <button
      type="button"
      className="icon-button"
      {...focusableDisabledProps({ disabled: added, onClick: () => addTrack({ ...target, label: basename(target.entryPath ?? target.key) }) })}
      data-added={added ? 'true' : undefined}
      aria-label={label}
      title={label}
    >
      {added ? <ListChecks size={16} aria-hidden="true" /> : <ListPlus size={16} aria-hidden="true" />}
    </button>
  )
}
