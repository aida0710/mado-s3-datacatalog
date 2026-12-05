import { useEffect, useEffectEvent, type RefObject } from 'react'

/**
 * ブラウザが自分で <dialog> を閉じたときに onClose を呼び、画面の状態も閉じたことにする。
 *
 * デザインシステムの Dialog は cancel を止めて (preventDefault) 開いたままにし、閉じるかどうかを呼び出し側に
 * 任せる。ところがブラウザは、止められない cancel (cancelable が false) を送ってくることがあり、そのときは
 * ネイティブの dialog だけが閉じる。React の側では開いたままなので、開き直すボタンを押しても何も起きなくなる。
 * insideRef は dialog の中の要素 (Dialog は dialog 要素の ref を渡さないため)。
 */
export function useNativeDialogClose(insideRef: RefObject<HTMLElement | null>, onClose: () => void): void {
  const handleClose = useEffectEvent(onClose)
  useEffect(() => {
    const dialog = insideRef.current?.closest('dialog')
    if (!dialog) return
    // close の知らせは閉じたあとで届く。部品を外すときに Dialog が呼ぶ close() の知らせは、届くころには
    // この受け手を外してある。開発時の StrictMode のように閉じてすぐ開き直したときは、届いた時点で開いているので見送る。
    const followClose = () => { if (!dialog.open) handleClose() }
    dialog.addEventListener('close', followClose)
    return () => dialog.removeEventListener('close', followClose)
  }, [insideRef])
}
