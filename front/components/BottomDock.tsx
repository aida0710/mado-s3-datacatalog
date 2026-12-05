import { useMemo, useState } from 'react'
import { ChevronDown, ChevronUp, PinOff } from 'lucide-react'
import { usePlayerDeck } from '../lib/playerDeck'
import { usePinnedPreviews } from '../lib/pinnedPreviews'
import { classify } from '../lib/api/mime'
import { previewItemContexts } from '../lib/previewItemContext'
import { useConnectionNames } from '../lib/useConnectionNames'
import { PlayerDeck } from './PlayerDeck'
import { PinnedPreviewCard } from './PinnedPreviewCard'
import { UndoNotice } from './UndoNotice'
import { useLocale } from '../i18n/useLocale'
import { translate } from '../i18n/translate'

// ドックの高さを <html> の --bottom-dock-height に書く。画面に貼り付くプレビューのドロワーが
// この分だけ低くなり、下端がドックの裏に隠れない。ドックが消えたら変数も消す。
function publishDockHeight(el: HTMLDivElement | null): (() => void) | undefined {
  if (!el) return undefined
  const root = document.documentElement
  const update = () => root.style.setProperty('--bottom-dock-height', `${el.offsetHeight}px`)
  update()
  const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update)
  observer?.observe(el)
  return () => {
    observer?.disconnect()
    root.style.removeProperty('--bottom-dock-height')
  }
}

// 画面下部に fixed でドックされる共通コンテナ。上 = 同期プレイヤー (PlayerDeck)、
// 下 = ピン留めプレビューのグリッド。fixed 要素を 2 つ重ねると z-index と
// 下部余白の管理が破綻するため、単一の fixed コンテナに 2 セクションを同居させる。
// 各セクションは独立に折りたたみ可 (プレイヤーの既存トグルと同型)。
// デッキ 0 トラック & ピン 0 件なら何も出さない。
// 左端はサイドバーの右に揃える (preview.css の .bottom-dock が .app-shell の
// data-navigation を見て決める)。
const NO_CONNECTION_NAMES: ReadonlyMap<string, string> = new Map()

export function BottomDock() {
  useLocale()
  const { tracks, clearedTrackCount } = usePlayerDeck()
  const { pins, clearPins, undoClearPins, clearedPinCount } = usePinnedPreviews()
  const [pinsCollapsed, setPinsCollapsed] = useState(false)
  // 接続の一覧を読めないあいだは、接続名を出さずにバケットとフォルダだけを出す。
  const connectionNames = useConnectionNames(tracks.length > 0 || pins.length > 0) ?? NO_CONNECTION_NAMES
  const pinContexts = useMemo(() => previewItemContexts(pins, connectionNames), [pins, connectionNames])
  // まとめて消した直後は空でも「元に戻す」を出しておくため、ドックを残す。
  const undoPending = clearedTrackCount > 0 || clearedPinCount > 0
  if (tracks.length === 0 && pins.length === 0 && !undoPending) return null
  const pinsUndoNotice = clearedPinCount > 0 && (
    <UndoNotice message={translate('bottomDock.unpinnedAll', { value0: clearedPinCount })} onUndo={undoClearPins} />
  )
  return (
    <div ref={publishDockHeight} className="bottom-dock touch-targets">
      {/* ドック全体は最大高さ付きで縦スクロール。ピンを積んでも本文を覆い尽くさない。 */}
      <div className="bottom-dock-scroll">
        <PlayerDeck connectionNames={connectionNames} />
        {pins.length > 0 && (
          <section className="dock-section">
            <div className="dock-section-header">
              <button
                type="button"
                className="dock-toggle"
                aria-expanded={!pinsCollapsed}
                onClick={() => setPinsCollapsed(c => !c)}
              >
                {pinsCollapsed
                  ? <ChevronUp size={16} aria-hidden="true" />
                  : <ChevronDown size={16} aria-hidden="true" />}
                <span>{translate('bottomDock.pinned', { value0: pins.length })}</span>
              </button>
              <button type="button" className="button small" onClick={clearPins}>
                <PinOff size={14} aria-hidden="true" />
                {translate('bottomDock.unpinAll')}</button>
            </div>
            {pinsUndoNotice}
            {!pinsCollapsed && (
              <div className="pinned-grid">
                {pins.map(item => (
                  <div
                    key={item.id}
                    className={
                      // tar アーカイブのカードはエントリ一覧テーブル + ページャを持ち、
                      // 狭いグリッドセルでは窮屈なので全幅にする。
                      item.entryPath == null && classify(item.key) === 'archive'
                        ? 'pinned-card-wide'
                        : undefined
                    }
                  >
                    <PinnedPreviewCard item={item} context={pinContexts.get(item.id)} />
                  </div>
                ))}
              </div>
            )}
          </section>
        )}
        {pins.length === 0 && pinsUndoNotice && <section className="dock-section">{pinsUndoNotice}</section>}
      </div>
    </div>
  )
}
