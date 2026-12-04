import { useId, useRef, useState } from 'react'
import { Download, Upload } from 'lucide-react'
import {
  readJsonFile, summaryText, type ImportMode, type ImportPreview, type ImportPreviews, type ImportResult, type ImportSummary,
} from '../lib/jsonFile'
import { Dialog } from '@mado/design-system/react'
import { localizeMessage } from '../i18n/localizeMessage'
import { useLocale } from '../i18n/useLocale'
import { translate } from '../i18n/translate'

// 結果の一行に並べる失敗の理由の数。失敗の総数は要約の文に出す。
const MAX_IMPORT_FAILURE_MESSAGES = 3

interface Props {
  /** 対象名 (例: 接続 / タグ)。隠し input の aria-label に使う。
   *  1 画面に複数置くとボタン名だけでは区別がつかないため。 */
  what: string
  /** エクスポート押下時。ファイルの組み立てと保存は呼び出し側。 */
  onExport: () => void
  /** インポート。読み込んだ JSON と取り込み方法を受け取り、件数のまとめを返す。 */
  onImport: (data: unknown, mode: ImportMode) => Promise<ImportSummary>
  /**
   * ファイルを読んだ直後に呼ぶ。違う種類のファイルなら Error を投げる (取り込み方法を選ぶ前に知らせる)。
   * 取り込み方法ごとの行き先を返すと、ダイアログに件数と名前を出し、置き換えで消えるものがあれば
   * 消す前にもう一度確かめる。null なら行き先は出さない。
   */
  inspectFile?: (data: unknown) => ImportPreviews | null
  /**
   * 取り込みの結果を呼び出し側で出すとき。渡すとボタンの下には何も出さない (見出しの下に置く通知など)。
   * 新しく取り込み始めたときは null で、前の結果を消してもらう。
   */
  onResult?: (result: ImportResult | null) => void
  /** 置き換えを選んだときに追加で伝えたい影響 (連鎖削除など)。 */
  replaceWarning?: string
  /** 完了後に一覧を取り直す。 */
  onDone?: () => void
  exportLabel?: string
  importLabel?: string
}

/** 読み込んだファイルと、取り込み方法のダイアログのどの段にいるか。 */
interface PickedFile {
  data: unknown
  previews: ImportPreviews | null
  /** 置き換えで消えるものの一覧を見せて、消してよいかを確かめている段。 */
  confirmingReplace: boolean
}

/** 取り込み方法ひとつ分の行き先 (件数と、消えるものの名前)。 */
function PreviewCounts({ preview }: { preview: ImportPreview }) {
  const counts = [
    translate('jsonFile.added', { value0: preview.added.length }),
    translate('jsonFile.skipped', { value0: preview.skipped.length }),
    translate('jsonFile.deleted', { value0: preview.removed.length }),
  ]
  return (
    <>
      <span className="import-export__counts">{counts.join(' / ')}</span>
      {preview.rejected.length > 0 && (
        <span className="import-export__rejected">
          {translate('importExportButtons.notImported', { value0: preview.rejected.length })}
          {preview.rejected.slice(0, MAX_IMPORT_FAILURE_MESSAGES).map(message => localizeMessage(message)).join(' / ')}
        </span>
      )}
    </>
  )
}

// 接続 / タグ / タグ割り当てで共通のインポート・エクスポート導線。
// <input type="file"> は見た目を揃えにくいので隠し、ボタンから click() で開く。
// 結果は onResult が無ければボタンの下に一行で出す (見出しの右に置かれるので、重い通知の枠は使わない)。
export function ImportExportButtons({
  what, onExport, onImport, inspectFile, onResult, onDone, replaceWarning,
  exportLabel = translate('importExportButtons.export'), importLabel = translate('importExportButtons.import'),
}: Props) {
  useLocale()
  const inputId = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  // onResult が無いときだけ使う、ボタンの下の結果。
  const [inlineResult, setInlineResult] = useState<ImportResult | null>(null)
  const showResult = (result: ImportResult | null) => (onResult ? onResult(result) : setInlineResult(result))

  // ファイルを読んだ時点では実行せず、取り込み方法を選んでもらう。
  // 置き換えは既存を消すので、黙って走らせない。
  const [picked, setPicked] = useState<PickedFile | null>(null)

  const handleFile = async (file: File) => {
    showResult(null)
    try {
      const data = await readJsonFile(file)
      const previews = inspectFile ? inspectFile(data) : null
      setPicked({ data, previews, confirmingReplace: false })
    } catch (e) {
      showResult({ kind: 'error', message: (e as Error).message })
    } finally {
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  const run = async (mode: ImportMode) => {
    if (!picked) return
    const { data } = picked
    setPicked(null)
    setBusy(true)
    showResult(null)
    try {
      showResult({ kind: 'summary', summary: await onImport(data, mode) })
      onDone?.()
    } catch (e) {
      showResult({ kind: 'error', message: (e as Error).message })
    } finally {
      setBusy(false)
    }
  }

  const chooseReplace = () => {
    if (picked?.previews && picked.previews.replace.removed.length > 0) {
      setPicked({ ...picked, confirmingReplace: true })
      return
    }
    void run('replace')
  }

  const inlineError = inlineResult?.kind === 'error' ? localizeMessage(inlineResult.message)
    : inlineResult?.summary.failed.slice(0, MAX_IMPORT_FAILURE_MESSAGES).map(message => localizeMessage(message)).join(' / ')
  const removedNames = picked?.previews?.replace.removed ?? []

  return (
    <div className="import-export">
      <button type="button" className="button small" onClick={onExport} disabled={busy}>
        <Download size={14} aria-hidden="true" />
        {exportLabel}
      </button>
      <button
        type="button"
        className="button small"
        onClick={() => inputRef.current?.click()}
        disabled={busy}
      >
        <Upload size={14} aria-hidden="true" />
        {busy ? translate('importExportButtons.importing') : importLabel}
      </button>
      <input
        ref={inputRef}
        id={inputId}
        type="file"
        accept="application/json,.json"
        hidden
        aria-label={translate('importExportButtons.import2', { value0: what })}
        onChange={e => {
          const f = e.target.files?.[0]
          if (f) void handleFile(f)
        }}
      />
      {inlineResult && (
        <p className="import-export__result">
          {inlineResult.kind === 'summary' && <span className="muted">{summaryText(inlineResult.summary)}</span>}
          {inlineError && <span className="import-export__error" role="alert">{inlineError}</span>}
        </p>
      )}

      {picked !== null && !picked.confirmingReplace && (
        <Dialog
          title={translate('importExportButtons.howToImport', { value0: what })}
          onClose={() => setPicked(null)}
          closeLabel={translate('common.close')}
          narrowLayout="sheet"
          footer={
            <>
              <button type="button" className="button" onClick={() => setPicked(null)}>{translate('common.cancel')}</button>
              <button type="button" className="button primary" onClick={() => void run('append')}>{translate('importExportButtons.append')}</button>
              <button type="button" className="button danger" onClick={chooseReplace}>
                {removedNames.length > 0
                  ? translate('importExportButtons.replaceWithDeletions', { value0: removedNames.length })
                  : translate('importExportButtons.replace')}
              </button>
            </>
          }
        >
          <div className="dialog-body import-export__choices">
            <p>
              <strong>{translate('importExportButtons.append')}</strong> {translate('importExportButtons.addItemsFromTheFileExistingItemsAre')}
              {picked.previews && <PreviewCounts preview={picked.previews.append} />}
            </p>
            <p>
              <strong>{translate('importExportButtons.replace')}</strong> {translate('importExportButtons.matchTheContentsOfTheFile')}<strong>{translate('importExportButtons.existingItemsMissingFromTheFileWillBe')}</strong>
              {translate('importExportButtons.itemsPresentInBothAreKeptWithoutBeing')}
              {picked.previews && <PreviewCounts preview={picked.previews.replace} />}
            </p>
            {replaceWarning && <p className="import-export__warning">{replaceWarning}</p>}
          </div>
        </Dialog>
      )}

      {picked?.confirmingReplace && (
        <Dialog
          title={translate('importExportButtons.deleteAndReplace', { value0: removedNames.length })}
          onClose={() => setPicked(null)}
          closeLabel={translate('common.close')}
          narrowLayout="sheet"
          footer={
            <>
              <button type="button" className="button" onClick={() => setPicked({ ...picked, confirmingReplace: false })}>
                {translate('importExportButtons.back')}
              </button>
              <button type="button" className="button danger" onClick={() => void run('replace')}>
                {translate('importExportButtons.deleteAndReplace', { value0: removedNames.length })}
              </button>
            </>
          }
        >
          <div className="dialog-body import-export__choices">
            <p>{translate('importExportButtons.theseItemsAreNotInTheFileAndWillBeDeleted', { value0: what })}</p>
            <ul className="import-export__removed">
              {removedNames.map(name => <li key={name}><strong>{name}</strong></li>)}
            </ul>
            {replaceWarning && <p className="import-export__warning">{replaceWarning}</p>}
          </div>
        </Dialog>
      )}
    </div>
  )
}
