import { useCallback, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react'
import { ChevronDown, ChevronUp, Download, Maximize2, Minimize2, RotateCcw, X } from 'lucide-react'
import { api } from '../lib/api/client'
import { classify } from '../lib/api/mime'
import { focusableDisabledProps } from '../lib/focusableDisabled'
import { hasViewablePreview, previewAccess } from '../lib/previewAccess'
import { focusPreviewedRow, PREVIEW_DRAWER_ID, PREVIEW_HEADING_ID } from '../lib/previewFocus'
import { previewItemId } from '../lib/previewItemId'
import { useCapabilities } from '../lib/useCapabilities'
import { usePreviewDrawerEscape } from '../lib/usePreviewDrawerEscape'
import { usePreviewSheet } from '../lib/usePreviewSheet'
import { PreviewText } from './PreviewText'
import { PreviewImage } from './PreviewImage'
import { PreviewAudio } from './PreviewAudio'
import { PreviewVideo } from './PreviewVideo'
import { PreviewArchive } from './PreviewArchive'
import { PreviewDisabledNotice } from './PreviewDisabledNotice'
import { AddToPlayerButton } from './AddToPlayerButton'
import { PinButton } from './PinButton'
import { useLocale } from '../i18n/useLocale'
import { translate } from '../i18n/translate'

/**
 * 一覧で前後に並ぶ、見せられるファイルへ移る操作。一覧の行の ↑↓ と同じ並びで、端では undefined
 * (ボタンを押せなくする)。
 */
export interface PreviewFileNavigation {
  onPrevious?: () => void
  onNext?: () => void
}

interface Props {
  connectionId: string
  bucket: string
  k: string | null
  onClose: () => void
  // 幅リサイズ用ハンドルのイベント (useDrawerResize から)。drawer の左端に置き、
  // drawer の高さに収まるようここ (drawer 内) で描画する。省略時はハンドル無し。
  onResizeStart?: (e: ReactPointerEvent) => void
  onResizeKeyDown?: (e: ReactKeyboardEvent) => void
  // 幅を既定 (画面追従) に戻す。widthCustomized=true (= ユーザが幅変更済) の時だけ
  // ヘッダにリセットボタンを出す。一覧と並ばない 900px 未満は CSS で隠す。
  onResetWidth?: () => void
  widthCustomized?: boolean
  // tar アーカイブを開いているときに、その中のどのエントリを開くか (URL の ?entry=)。
  // アーカイブ以外の種別では意味を持たないので単に無視される。
  entry?: string | null
  onEntryChange?: (entryPath: string | null) => void
  /** 開いているファイルが一覧に無い (別のページ・URL から直に開いた) ときは渡さない。前後のボタンを出さない。 */
  fileNavigation?: PreviewFileNavigation
}

/**
 * 一覧の右に出すプレビュー。上の帯にファイルのパスと操作 (前後のファイル・幅を戻す・同期プレイヤーに追加・
 * ピン留め・ダウンロード・閉じる)、その下に種別ごとのプレビューを置く。900px 未満は、一覧の上に重ねる
 * 画面下からのシートにし、後ろの一覧を暗くする (usePreviewSheet)。シートは帯のボタンで画面いっぱいに広げられる。
 *
 * Escape (ドロワーの中か一覧の中で押したとき)・閉じるボタン・シートの後ろの暗い所を押すと閉じ、
 * 開いた行へフォーカスを戻す。一覧の行とは id と aria-controls でつながる (lib/previewFocus.ts)。
 */
export function PreviewDrawer({
  connectionId, bucket, k, onClose,
  onResizeStart, onResizeKeyDown, onResetWidth, widthCustomized,
  entry, onEntryChange, fileNavigation,
}: Props) {
  useLocale()
  const caps = useCapabilities(connectionId)
  // 中身のプレビューが「対象が無い」と知らせてきたファイル。ファイルを切り替えたら自然に外れるよう、
  // 真偽ではなく対象を覚える。無いファイルにはピン留めもダウンロードも出さない。
  const objectId = previewItemId({ connectionId, bucket, key: k ?? '' })
  const [missingObjectId, setMissingObjectId] = useState<string | null>(null)
  const reportMissing = useCallback(() => setMissingObjectId(objectId), [objectId])
  const { sheet, fullscreen, toggleFullscreen, layerRef, drawerRef, headingRef, focusPreviewedRowAfterClose } = usePreviewSheet(k)
  // 閉じたら開いた行へフォーカスを戻す。キーボードで閉じたあと、一覧の先頭からたどり直さずに済むように。
  // シートの間は一覧が inert なので、閉じてから戻す (usePreviewSheet)。
  const closeAndRestoreFocus = useCallback((): void => {
    if (sheet) focusPreviewedRowAfterClose()
    else focusPreviewedRow()
    onClose()
  }, [sheet, focusPreviewedRowAfterClose, onClose])
  usePreviewDrawerEscape({
    open: k != null,
    drawerRef,
    // 一覧の行で押したなら、フォーカスはもうその行にある。
    onEscape: ({ fromList }) => (fromList ? onClose() : closeAndRestoreFocus()),
  })
  if (!k) return null
  const missing = missingObjectId === objectId
  const kind = classify(k)
  const access = previewAccess({ key: k }, caps)
  const viewable = hasViewablePreview(access)
  const filename = k.split('/').pop() ?? 'file'
  return (
    // シートと後ろの幕をまとめる要素。この外を inert にする (usePreviewSheet)。箱は作らない (display: contents)。
    <div className="drawer-layer" ref={layerRef}>
      {/* シートの後ろの一覧を暗くし、押すと閉じる。キーボードでは Escape と閉じるボタンで閉じられる。 */}
      {sheet && <div className="drawer-sheet-backdrop" onClick={closeAndRestoreFocus} aria-hidden="true" />}
      <aside
        className={sheet && fullscreen ? 'drawer fullscreen' : 'drawer'}
        ref={drawerRef}
        id={PREVIEW_DRAWER_ID}
        aria-labelledby={PREVIEW_HEADING_ID}
        // シートの間は後ろを操作できないので、読み上げにもモーダルのダイアログとして伝える。
        role={sheet ? 'dialog' : undefined}
        aria-modal={sheet ? true : undefined}
      >
        {onResizeStart && (
          <div
            className="drawer-resize-handle"
            role="separator"
            aria-orientation="vertical"
            aria-label={translate('previewDrawer.resizePreviewUseLeftAndRightArrowKeys')}
            tabIndex={0}
            onPointerDown={onResizeStart}
            onKeyDown={onResizeKeyDown}
          />
        )}
        <header className="drawer-header">
          {/* 開いている行でもう一度 Enter を押すと、ここへフォーカスが移る (EntryTable)。 */}
          <h2 className="drawer-path mono" ref={headingRef} id={PREVIEW_HEADING_ID} tabIndex={-1}>{k}</h2>
          <div className="drawer-actions">
            {fileNavigation && <FileNavigationButtons navigation={fileNavigation} />}
            {onResetWidth && widthCustomized && (
              <button
                type="button"
                className="icon-button drawer-reset"
                onClick={onResetWidth}
                aria-label={translate('previewDrawer.resetPreviewWidth')}
                title={translate('previewDrawer.resetPreviewWidth')}
              >
                <RotateCcw size={16} aria-hidden="true" />
              </button>
            )}
            {/* 音声は聞いてすぐ比べに回せるよう、同期プレイヤーへ積むボタンを置く。 */}
            {kind === 'audio' && access.content && !missing && (
              <AddToPlayerButton target={{ connectionId, bucket, key: k }} />
            )}
            {/* 一覧の行のメニューと同じく、見せられるものが無いファイルは留めない。tar はカードに中身の一覧が出る。
                留めるのは今開いている k だけなので entryPath なしで渡す (tar の中のエントリは TarEntryModal が留める)。 */}
            {viewable && !missing && <PinButton target={{ connectionId, bucket, key: k }} />}
            {caps.download && !missing && (
              <a
                className="icon-button"
                href={api.downloadUrl(connectionId, bucket, k)}
                download={filename}
                aria-label={translate('common.download', { value0: filename })}
                title={translate('common.download2')}
              >
                <Download size={16} aria-hidden="true" />
              </a>
            )}
            {sheet && <SheetFullscreenButton fullscreen={fullscreen} onToggle={toggleFullscreen} />}
            <button
              type="button"
              className="icon-button"
              onClick={closeAndRestoreFocus}
              aria-label={translate('previewDrawer.closePreview')}
              title={translate('common.close')}
            >
              <X size={18} aria-hidden="true" />
            </button>
          </div>
        </header>
        <div className="drawer-body">
          {/* ファイル切替でコピー完了の表示をリセットするため key で再マウントする。
              本文の切り替えは useSniffedText が url をキーに持つので key に依存しない。 */}
          {/* 画像 / 音声 / アーカイブ以外はすべてテキストとして開こうとする。
              中身がバイナリなら PreviewText 側が「プレビュー非対応」を出す。 */}
          {/* 権限で閉じられている種別は理由を出す。音声は再生できなくても解析が許されていれば
              PreviewAudio が波形と情報を出し、再生の場所に理由を書く。 */}
          {!viewable && <PreviewDisabledNotice capability={access.contentCapability} />}
          {kind === 'unknown' && access.content && (
            <PreviewText key={`${connectionId}|${bucket}|${k}`} connectionId={connectionId} bucket={bucket} k={k} onMissing={reportMissing} />
          )}
          {kind === 'image' && access.content && (
            <PreviewImage connectionId={connectionId} bucket={bucket} k={k} onMissing={reportMissing} />
          )}
          {kind === 'audio' && viewable && (
            <PreviewAudio
              key={`${connectionId}|${bucket}|${k}`}
              connectionId={connectionId}
              bucket={bucket}
              k={k}
              onMissing={reportMissing}
            />
          )}
          {kind === 'video' && access.content && (
            <PreviewVideo
              key={`${connectionId}|${bucket}|${k}`}
              connectionId={connectionId}
              bucket={bucket}
              k={k}
              onMissing={reportMissing}
            />
          )}
          {kind === 'archive' && access.content && (
            <PreviewArchive
              // ファイル切替時に内部 state (offset / pageSize) を一括リセットする。
              key={`${connectionId}|${bucket}|${k}`}
              connectionId={connectionId}
              bucket={bucket}
              k={k}
              // URL (?entry=) と繋ぐのはこの経路だけ。ピンカードから描画される
              // PreviewArchive には渡さない (PreviewArchive 側のコメント参照)。
              initialEntry={entry ?? null}
              onEntryChange={onEntryChange}
            />
          )}
        </div>
      </aside>
    </div>
  )
}

/**
 * 一覧の前後の見せられるファイルへ移るボタン。音声は再生ボタンを押すまで鳴らない (↑↓ と同じ)。
 * 端のファイルに着いて押せなくなっても、フォーカスは残す (続けて逆向きへ戻れるように)。
 */
function FileNavigationButtons({ navigation }: { navigation: PreviewFileNavigation }) {
  useLocale()
  const { onPrevious, onNext } = navigation
  return (
    <>
      <button
        type="button"
        className="icon-button"
        {...focusableDisabledProps({ disabled: !onPrevious, onClick: onPrevious })}
        aria-label={translate('previewDrawer.previousFile')}
        title={translate('previewDrawer.previousFile')}
      >
        <ChevronUp size={16} aria-hidden="true" />
      </button>
      <button
        type="button"
        className="icon-button"
        {...focusableDisabledProps({ disabled: !onNext, onClick: onNext })}
        aria-label={translate('previewDrawer.nextFile')}
        title={translate('previewDrawer.nextFile')}
      >
        <ChevronDown size={16} aria-hidden="true" />
      </button>
    </>
  )
}

/** シートを画面いっぱいに広げる・元の高さへ戻すボタン。画像や長いテキストを広く見たいときに使う。 */
function SheetFullscreenButton({ fullscreen, onToggle }: { fullscreen: boolean; onToggle: () => void }) {
  useLocale()
  const label = translate(fullscreen ? 'previewDrawer.exitFullscreen' : 'previewDrawer.enterFullscreen')
  const Icon = fullscreen ? Minimize2 : Maximize2
  return (
    <button type="button" className="icon-button" onClick={onToggle} aria-label={label} title={label}>
      <Icon size={16} aria-hidden="true" />
    </button>
  )
}
