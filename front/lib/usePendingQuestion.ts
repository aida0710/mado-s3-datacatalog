import { useState } from 'react'

/**
 * 処理の途中で利用者に「はい / いいえ」を聞き、答えを Promise で受け取る。
 * question がある間だけ呼び出し側がダイアログを出し、ボタンで answer を呼ぶ。
 * インポートのように、続きの処理が答えで分かれるときに使う。
 */
export function usePendingQuestion<Question>() {
  const [pending, setPending] = useState<{ question: Question; resolve: (yes: boolean) => void } | null>(null)
  const ask = (question: Question) => new Promise<boolean>(resolve => setPending({ question, resolve }))
  const answer = (yes: boolean) => {
    pending?.resolve(yes)
    setPending(null)
  }
  return { question: pending?.question ?? null, ask, answer }
}
