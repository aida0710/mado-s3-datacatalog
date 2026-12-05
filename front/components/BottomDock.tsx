import { useMemo, useState } from 'react'
import { ChevronDown, ChevronUp, PinOff } from 'lucide-react'
import { usePlayerDeck } from '../lib/playerDeck'
import { usePinnedPreviews } from '../lib/pinnedPreviews'
import { classify } from '../lib/api/mime'
import { previewItemContexts } from '../lib/previewItemContext'
import { useBottomDockResize, BOTTOM_DOCK_MAX_HEIGHT_RATIO, BOTTOM_DOCK_MIN_HEIGHT_PX } from '../lib/useBottomDockResize'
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
// 下 = ピン留めプレビューの 1 列 (横にスクロールする)。fixed 要素を 2 つ重ねると z-index と
// 下部余白の管理が破綻するため、単一の fixed コンテナに 2 セクションを同居させる。
// 各セクションは独立に折りたたみ可 (プレイヤーの既存トグルと同型)。
// 上端の境目をドラッグするか、境目にフォーカスして上下の矢印キーで、ドックの高さを変えられる
// (useBottomDockResize)。同期プレイヤーの再生の行は、低くしてピンまでスクロールしても上端に残る (PlayerDeck)。
// デッキ 0 トラック & ピン 0 件なら何も出さない。
// 左端はサイドバーの右に揃える (preview.css の .bottom-dock が .app-shell の
// data-navigation を見て決める)。
const NO_CONNECTION_NAMES: ReadonlyMap<string, string> = new Map()

export function BottomDock() {
  useLocale()
  const { tracks, clearedTrackCount } = usePlayerDeck()
  const { pins, clearPins, undoClearPins, clearedPinCount } = usePinnedPreviews()
  const [pinsCollapsed, setPinsCollapsed] = useState(false)
  // 分けて受け取る。まとめたオブジェクトのまま ref={} に渡すと、react-hooks の lint が中の値をすべて ref と見なす。
  const { observeScrollElement, height: dockHeight, measuredHeight: dockMeasuredHeight, dragging: dockResizing, ...dockResizeHandlers } = useBottomDockResize()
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
      <div
        className="bottom-dock-resize-handle"
        role="separator"
        aria-orientation="horizontal"
        aria-label={translate('bottomDock.resizeDockUseUpAndDownArrowKeys')}
        aria-valuemin={BOTTOM_DOCK_MIN_HEIGHT_PX}
        aria-valuemax={Math.round(window.innerHeight * BOTTOM_DOCK_MAX_HEIGHT_RATIO)}
        aria-valuenow={dockMeasuredHeight}
        tabIndex={0}
        data-dragging={dockResizing ? 'true' : undefined}
        onPointerDown={dockResizeHandlers.onPointerDown}
        onPointerMove={dockResizeHandlers.onPointerMove}
        onPointerUp={dockResizeHandlers.onPointerEnd}
        onPointerCancel={dockResizeHandlers.onPointerEnd}
        onKeyDown={dockResizeHandlers.onKeyDown}
      />
      {/* ドック全体は最大高さ付きで縦スクロール。ピンを積んでも本文を覆い尽くさない。変えた高さも、
          画面を縮めたときに上限 (画面の 80%) を超えないよう min() で抑える。 */}
      <div
        ref={observeScrollElement}
        className="bottom-dock-scroll"
        style={dockHeight != null ? { maxHeight: `min(${dockHeight}px, ${BOTTOM_DOCK_MAX_HEIGHT_RATIO * 100}vh)` } : undefined}
      >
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
                      // ほかのカードの幅では窮屈なので広くする。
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
