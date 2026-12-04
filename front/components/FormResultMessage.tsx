import { useEffect, useRef } from 'react'
import { localizeMessage } from '../i18n/localizeMessage'
import { useLocale } from '../i18n/useLocale'

export interface FormResult {
  kind: 'error' | 'success'
  message: string
}

/**
 * フォームの送信の結果を、押したボタンの近く（フォームの中）に出す。ページの上端に出すと、
 * 一覧の下のフォームからは画面の外になり、押しても何も起きなかったように見えるため。
 * 結果が変わったら、その位置まで送ってフォーカスを移す（失敗の理由を読み上げてから直せるように）。
 */
export function FormResultMessage({ result }: { result: FormResult | null }) {
  useLocale()
  const messageRef = useRef<HTMLParagraphElement>(null)
  useEffect(() => {
    if (!result) return
    // jsdom には scrollIntoView が無い。
    messageRef.current?.scrollIntoView?.({ block: 'nearest' })
    messageRef.current?.focus({ preventScroll: true })
  }, [result])
  if (!result) return null
  return (
    <p
      ref={messageRef}
      className={`notice ${result.kind} form-result`}
      role={result.kind === 'error' ? 'alert' : 'status'}
      tabIndex={-1}
    >
      {localizeMessage(result.message)}
    </p>
  )
}
