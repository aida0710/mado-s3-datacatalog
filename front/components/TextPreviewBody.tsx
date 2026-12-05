import { useMemo, type ReactNode } from 'react'
import { Eye, WrapText } from 'lucide-react'
import { useCodeLanguage } from '@mado/design-system/react'
import { CODE_LANGUAGE_STORAGE_KEY } from '../lib/codeLanguage'
import { fmtSize, prettyPrintJson } from '../lib/format'
import { TEXT_HEAD_BYTES } from '../lib/textSniff'
import { useCompactLayout } from '../lib/useCompactLayout'
import { useExtensionToggle } from '../lib/useExtensionToggle'
import { CodeFormatSelect, CodeView } from './CodeView'
import { CopyButton } from './CopyButton'
import { MarkdownView } from './MarkdownView'
import { useLocale } from '../i18n/useLocale'
import { translate } from '../i18n/translate'

// 折り返しと Markdown のプレビューは、選んだ値を拡張子ごとに覚える。
const WRAP_STORAGE_KEY = 'mado.preview.wrapLines'
const MARKDOWN_PREVIEW_STORAGE_KEY = 'mado.preview.renderMarkdown'

/** 帯を詰めずに 1 行に並べるのに要る幅。帯は折り返さず (preview.css)、並べきれない分は右へはみ出すので、はみ出しまで含めた幅を測る。 */
function naturalToolbarWidth(toolbar: HTMLDivElement): number {
  return toolbar.scrollWidth
}

interface Props {
  /** 拡張子で形式を推測し、選んだ見え方を拡張子ごとに覚えるためのファイル名。 */
  name: string
  /** 読み込んだ先頭 (useSniffedText)。 */
  text: string
  truncated: boolean
  /** ファイル全体のバイト数 (useSniffedText)。API が返さず分からなければ null。 */
  totalBytes: number | null
  /** 帯の右端に足す操作 (tar のエントリのピン留めなど)。 */
  actions?: ReactNode
}

/**
 * 読み込んだテキストのプレビュー。ドロワーと tar のエントリのモーダルで同じ作りにする。
 * 帯の左に行数・表示形式・折り返し、右にコピーと呼び出し側の操作を置き、その下に本文を出す。
 * 切り替えとコピーはアイコンだけのボタンにする。ラベルを並べると、ドロワーの既定の幅やピンのカードで
 * 帯が 2〜3 行に折り返し、本文が下がるため。名前はツールチップ (title) と読み上げ (aria-label) で出す。
 * 帯は折り返さない。それでも並べきれない幅 (ドロワーの既定の幅、ピンのカード、幅 390 のダイアログ) では、
 * 「表示形式」の文字を読み上げだけに残し、表示形式の選択欄を縮めて 1 行に収める (帯の compact)。
 */
export function TextPreviewBody({ name, text, truncated, totalBytes, actions }: Props) {
  useLocale()
  if (text.length === 0) {
    return (
      <>
        {actions != null && (
          <div className="preview-toolbar">
            <div className="preview-actions">{actions}</div>
          </div>
        )}
        {/* 黒い空の枠だけでは、空なのか読み込みに失敗したのかが分からない。 */}
        <p className="muted">{translate('textPreview.emptyFile', { value0: fmtSize(0) })}</p>
      </>
    )
  }
  return <LoadedText name={name} text={text} truncated={truncated} totalBytes={totalBytes} actions={actions} />
}

function LoadedText({ name, text: loadedText, truncated, totalBytes, actions }: Props) {
  useLocale()
  const { ref: toolbarRef, compact: compactToolbar } = useCompactLayout(naturalToolbarWidth)
  // 同じ JSON は、開いた場所によらず同じ見え方にする。
  const text = useMemo(() => prettyPrintJson(name, loadedText), [name, loadedText])
  const code = useCodeLanguage({ storageKey: CODE_LANGUAGE_STORAGE_KEY, fileName: name, text })
  const wrap = useExtensionToggle({ storageKey: WRAP_STORAGE_KEY, fileName: name })
  const markdownPreview = useExtensionToggle({ storageKey: MARKDOWN_PREVIEW_STORAGE_KEY, fileName: name })
  const isMarkdown = code.language === 'markdown'
  const rendersMarkdown = isMarkdown && markdownPreview.on
  const shownSize = fmtSize(TEXT_HEAD_BYTES)

  return (
    <>
      <div ref={toolbarRef} className={compactToolbar ? 'preview-toolbar text-preview-toolbar compact' : 'preview-toolbar text-preview-toolbar'}>
        <div className="preview-info">
          <span className="muted mono">{translate('textPreview.lines', { value0: countLines(text) })}</span>
          <CodeFormatSelect code={code} labelHidden={compactToolbar} />
          {isMarkdown && (
            <ToggleButton
              pressed={markdownPreview.on}
              onToggle={markdownPreview.toggle}
              icon={<Eye size={16} aria-hidden="true" />}
              label={translate('textPreview.renderMarkdown')}
            />
          )}
          {!rendersMarkdown && (
            <ToggleButton
              pressed={wrap.on}
              onToggle={wrap.toggle}
              icon={<WrapText size={16} aria-hidden="true" />}
              label={translate('textPreview.wrapLines')}
            />
          )}
        </div>
        <div className="preview-actions">
          <CopyButton
            value={text}
            label={truncated ? translate('textPreview.copyShownPart', { value0: shownSize }) : translate('previewText.copyContent')}
            iconOnly
          />
          {actions}
        </div>
      </div>
      {truncated && (
        <p className="notice warning">
          {totalBytes != null
            ? translate('textPreview.truncatedOf', { value0: shownSize, value1: fmtSize(totalBytes) })
            : translate('textPreview.truncated', { value0: shownSize })}
        </p>
      )}
      {rendersMarkdown
        ? <MarkdownView source={text} className="preview-markdown" />
        : <CodeView text={text} language={code.language} className="preview-code" wrap={wrap.on} />}
    </>
  )
}

/** オンとオフを切り替えるアイコンのボタン。オンの間は preview.css が --accent の色と淡い塗りで示す。 */
function ToggleButton({ pressed, onToggle, icon, label }: {
  pressed: boolean
  onToggle: () => void
  icon: ReactNode
  label: string
}) {
  return (
    <button type="button" className="icon-button" aria-pressed={pressed} aria-label={label} title={label} onClick={onToggle}>
      {icon}
    </button>
  )
}

/** 行数。末尾の改行で 1 行余分に数えない。 */
function countLines(text: string): number {
  const trimmed = text.endsWith('\n') ? text.slice(0, -1) : text
  return trimmed.length === 0 ? 0 : trimmed.split('\n').length
}
