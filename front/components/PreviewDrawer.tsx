import { useCallback, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react'
import { ArrowUp, ChevronDown, ChevronUp, Download, Pin, RotateCcw, X } from 'lucide-react'
import { api } from '../lib/api/client'
import { classify } from '../lib/api/mime'
import { canPinFile } from '../lib/canPinFile'
import { usePinnedPreviews } from '../lib/pinnedPreviews'
import { hasViewablePreview, previewAccess } from '../lib/previewAccess'
import { focusPreviewedRow, PREVIEW_DRAWER_ID, PREVIEW_HEADING_ID } from '../lib/previewFocus'
import { previewItemId } from '../lib/previewItemId'
import { useCapabilities } from '../lib/useCapabilities'
import { usePreviewDrawerEscape } from '../lib/usePreviewDrawerEscape'
import { useStackedPreviewFocus } from '../lib/useStackedPreviewFocus'
import { PreviewText } from './PreviewText'
import { PreviewImage } from './PreviewImage'
import { PreviewAudio } from './PreviewAudio'
import { PreviewVideo } from './PreviewVideo'
import { PreviewArchive } from './PreviewArchive'
import { PreviewDisabledNotice } from './PreviewDisabledNotice'
import { AddToPlayerButton } from './AddToPlayerButton'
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
 * ピン留め・ダウンロード・閉じる)、その下に種別ごとのプレビューを置く。
 *
 * Escape (ドロワーの中か一覧の中で押したとき) と閉じるボタンで閉じ、開いた行へフォーカスを戻す。
 * 一覧の行とは id と aria-controls でつながる (lib/previewFocus.ts)。
 */
export function PreviewDrawer({
  connectionId, bucket, k, onClose,
  onResizeStart, onResizeKeyDown, onResetWidth, widthCustomized,
  entry, onEntryChange, fileNavigation,
}: Props) {
  useLocale()
  const { pins, addPin } = usePinnedPreviews()
  const caps = useCapabilities(connectionId)
  // 中身のプレビューが「対象が無い」と知らせてきたファイル。ファイルを切り替えたら自然に外れるよう、
  // 真偽ではなく対象を覚える。無いファイルにはピン留めもダウンロードも出さない。
  const objectId = previewItemId({ connectionId, bucket, key: k ?? '' })
  const [missingObjectId, setMissingObjectId] = useState<string | null>(null)
  const reportMissing = useCallback(() => setMissingObjectId(objectId), [objectId])
  const { stacked, drawerRef, headingRef, returnToList } = useStackedPreviewFocus(k)
  // 閉じたら開いた行へフォーカスを戻す。キーボードで閉じたあと、一覧の先頭からたどり直さずに済むように。
  // 900px 未満は一覧の下に積まれているので、押した行まで送って戻す (useStackedPreviewFocus)。「一覧へ戻る」も
  // 閉じて戻る。開いたままだと同じ行をもう一度押しても開いているファイルが変わらず、プレビューへ送られないため。
  const closeAndRestoreFocus = useCallback((): void => {
    if (stacked) returnToList()
    else focusPreviewedRow()
    onClose()
  }, [stacked, returnToList, onClose])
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
  // ドロワーのピン留めは「今開いている k」だけを対象にする (tar 内エントリは扱わない
  // — それは TarEntryModal 側のピン留めが担当する) ので entryPath なしの ID で比較する。
  const alreadyPinned = pins.some(p => p.id === objectId)
  const pinLabel = alreadyPinned ? translate('previewDrawer.pinned') : translate('common.pin')
  return (
    <aside className="drawer" ref={drawerRef} id={PREVIEW_DRAWER_ID} aria-labelledby={PREVIEW_HEADING_ID}>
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
        {/* 900px 未満は一覧の下に積まれ、一覧まで遠いので戻るボタンを置く。 */}
        {stacked && (
          <button type="button" className="button small drawer-back" onClick={closeAndRestoreFocus}>
            <ArrowUp size={14} aria-hidden="true" />
            {translate('previewDrawer.backToList')}
          </button>
        )}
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
          {/* 一覧の行のメニューと同じ判定 (tar アーカイブ自体と、見せられるものが無いファイルは留めない)。 */}
          {canPinFile({ key: k, viewable }) && !missing && (
            <button
              type="button"
              className="icon-button"
              onClick={() => addPin({ connectionId, bucket, key: k })}
              disabled={alreadyPinned}
              data-added={alreadyPinned ? 'true' : undefined}
              aria-label={pinLabel}
              title={pinLabel}
            >
              <Pin size={16} fill={alreadyPinned ? 'currentColor' : 'none'} aria-hidden="true" />
            </button>
          )}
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
  )
}

/** 一覧の前後の見せられるファイルへ移るボタン。音声は再生ボタンを押すまで鳴らない (↑↓ と同じ)。 */
function FileNavigationButtons({ navigation }: { navigation: PreviewFileNavigation }) {
  useLocale()
  const { onPrevious, onNext } = navigation
  return (
    <>
      <button
        type="button"
        className="icon-button"
        onClick={onPrevious}
        disabled={!onPrevious}
        aria-label={translate('previewDrawer.previousFile')}
        title={translate('previewDrawer.previousFile')}
      >
        <ChevronUp size={16} aria-hidden="true" />
      </button>
      <button
        type="button"
        className="icon-button"
        onClick={onNext}
        disabled={!onNext}
        aria-label={translate('previewDrawer.nextFile')}
        title={translate('previewDrawer.nextFile')}
      >
        <ChevronDown size={16} aria-hidden="true" />
      </button>
    </>
  )
}
