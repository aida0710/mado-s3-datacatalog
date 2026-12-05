import { Undo2 } from 'lucide-react'
import { useLocale } from '../i18n/useLocale'
import { translate } from '../i18n/translate'

/**
 * まとめて消したあとに、しばらく出しておく「元に戻す」。消したことを読み上げにも伝える (role=status)。
 * 消える時間は useUndoableClear が決める。
 */
export function UndoNotice({ message, onUndo }: { message: string; onUndo: () => void }) {
  useLocale()
  return (
    <div className="undo-notice" role="status">
      <span>{message}</span>
      <button type="button" className="button small" onClick={onUndo}>
        <Undo2 size={14} aria-hidden="true" />
        {translate('undoNotice.undo')}
      </button>
    </div>
  )
}
