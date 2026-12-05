import { useRef, type MouseEvent, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { moveKeyboardFocusPast } from '../lib/moveKeyboardFocusPast'
import { useLocale } from '../i18n/useLocale'
import { translate } from '../i18n/translate'

interface DismissibleNoticeProps {
  tone: 'success' | 'error' | 'warning'
  children: ReactNode
  onDismiss: () => void
}

/** 閉じるボタンの付いた知らせ。操作の結果のように、読んだら消してよいものに使う。 */
export function DismissibleNotice({ tone, children, onDismiss }: DismissibleNoticeProps) {
  useLocale()
  const noticeRef = useRef<HTMLDivElement>(null)
  const dismiss = (click: MouseEvent) => {
    if (noticeRef.current) moveKeyboardFocusPast(noticeRef.current, click)
    onDismiss()
  }
  return (
    <div ref={noticeRef} className={`notice ${tone} dismissible-notice`} role={tone === 'error' ? 'alert' : 'status'}>
      <div className="dismissible-notice__body">{children}</div>
      <button
        type="button"
        className="icon-button"
        aria-label={translate('common.close')}
        title={translate('common.close')}
        onClick={dismiss}
      >
        <X size={16} aria-hidden="true" />
      </button>
    </div>
  )
}
