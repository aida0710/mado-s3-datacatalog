import { useId, useRef, useState } from 'react'
import { Download, Upload } from 'lucide-react'
import {
  readJsonFile, type ImportMode, type ImportPreview, type ImportPreviews, type ImportResult, type ImportSummary,
} from '../lib/jsonFile'
import { Dialog } from '@mado/design-system/react'
import { localizeMessage } from '../i18n/localizeMessage'
import { useLocale } from '../i18n/useLocale'
import { translate } from '../i18n/translate'

// 取り込み方法のダイアログに並べる、取り込めない項目の理由の数。総数は文に出す。
const MAX_REJECTED_MESSAGES = 3

interface Props {
  /** 対象名 (例: 接続 / タグ)。隠し input の aria-label に使う。
   *  1 画面に複数置くとボタン名だけでは区別がつかないため。 */
  what: string
  /** エクスポート押下時。ファイルの組み立てと保存は呼び出し側。 */
  onExport: () => void
  /**
   * インポート。読み込んだ JSON と取り込み方法を受け取り、件数のまとめを返す。
   * 渡さなければ取り込みのボタンを出さない (取り込む権限が無いときなど)。
   */
  onImport?: (data: unknown, mode: ImportMode) => Promise<ImportSummary>
  /**
   * ファイルを読んだ直後に呼ぶ。違う種類のファイルなら Error を投げる (取り込み方法を選ぶ前に知らせる)。
   * 取り込み方法ごとの行き先を返すと、ダイアログに件数と名前を出し、置き換えで消えるものがあれば
   * 消す前にもう一度確かめる。null なら行き先は出さない。
   */
  inspectFile: (data: unknown) => ImportPreviews | null
  /**
   * 取り込みの結果 (件数のまとめか、取り込めなかった理由) を出してもらう。見出しの帯の中に出すと
   * 帯が折れるので、呼び出し側が見出しの下に ImportResultNotice で出す。
   * 新しく取り込み始めたときは null で、前の結果を消してもらう。
   */
  onResult: (result: ImportResult | null) => void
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
          {preview.rejected.slice(0, MAX_REJECTED_MESSAGES).map(message => localizeMessage(message)).join(' / ')}
        </span>
      )}
    </>
  )
}

// 接続 / タグ / タグ割り当てで共通のインポート・エクスポート導線。
// <input type="file"> は見た目を揃えにくいので隠し、ボタンから click() で開く。
export function ImportExportButtons({
  what, onExport, onImport, inspectFile, onResult, onDone, replaceWarning,
  exportLabel = translate('importExportButtons.export'), importLabel = translate('importExportButtons.import'),
}: Props) {
  useLocale()
  const inputId = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)

  // ファイルを読んだ時点では実行せず、取り込み方法を選んでもらう。
  // 置き換えは既存を消すので、黙って走らせない。
  const [picked, setPicked] = useState<PickedFile | null>(null)

  const handleFile = async (file: File) => {
    onResult(null)
    try {
      const data = await readJsonFile(file)
      setPicked({ data, previews: inspectFile(data), confirmingReplace: false })
    } catch (e) {
      onResult({ kind: 'error', message: (e as Error).message })
    } finally {
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  const run = async (mode: ImportMode) => {
    if (!picked || !onImport) return
    const { data } = picked
    setPicked(null)
    setBusy(true)
    onResult(null)
    try {
      onResult({ kind: 'summary', summary: await onImport(data, mode) })
      onDone?.()
    } catch (e) {
      onResult({ kind: 'error', message: (e as Error).message })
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

  const removedNames = picked?.previews?.replace.removed ?? []

  return (
    <div className="import-export">
      <button type="button" className="button small" onClick={onExport} disabled={busy}>
        <Download size={14} aria-hidden="true" />
        {exportLabel}
      </button>
      {onImport && (
        <>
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
        </>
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
