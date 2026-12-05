import { usePinnedPreviews } from './pinnedPreviews'
import { usePlayerDeck } from './playerDeck'

/**
 * 画面の下に BottomDock (同期プレイヤーとピン留め) が出ているか。トラックやピンがある間に加えて、
 * まとめて外した直後に「元に戻す」を出している間も出ている。
 * 本文の下の余白 (App の MainContent) をドックと同じ条件で広げ、「元に戻す」の帯が本文に重ならないようにする。
 */
export function useBottomDockVisible(): boolean {
  const { tracks, clearedTrackCount } = usePlayerDeck()
  const { pins, clearedPinCount } = usePinnedPreviews()
  return tracks.length > 0 || pins.length > 0 || clearedTrackCount > 0 || clearedPinCount > 0
}
