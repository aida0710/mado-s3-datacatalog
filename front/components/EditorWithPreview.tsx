// README の編集ページ (EditorShell) の、エディタとプレビューを切り替える部分。
// 上の帯に「編集」「プレビュー」のボタンを置き、その下にエディタかプレビューのどちらかを出す。
// プレビューは README の表示と同じ MarkdownView (.markdown-body) で、保存前の本文を描く。

import type { MouseEvent, ReactNode } from 'react'
import { Eye, Pencil } from 'lucide-react'
import { MarkdownView } from './MarkdownView'
import { useLocale } from '../i18n/useLocale'
import { translate } from '../i18n/translate'

export type EditorMode = 'edit' | 'preview'

interface Props {
  mode: EditorMode
  onModeChange: (mode: EditorMode) => void
  body: string
  /** Monaco エディタ。 */
  editor: ReactNode
}

// README の相対リンクは、README を表示するディレクトリの URL を基準に書く (readmeLinks.ts)。プレビューは編集ページ
// (/edit-readme/…) の中にあるので、ここで押すと存在しない編集ページへ移ってしまう。プレビューの中のリンクでは移らない。
function stayOnEditPage(event: MouseEvent<HTMLElement>) {
  if ((event.target as Element).closest('a')) event.preventDefault()
}

export function EditorWithPreview({ mode, onModeChange, body, editor }: Props) {
  useLocale()
  return (
    <div className="editpage__workspace">
      <div className="editpage__panebar">
        <div className="editpage__mode" role="group" aria-label={translate('editorShell.view')}>
          <button type="button" className="button small" aria-pressed={mode === 'edit'} onClick={() => onModeChange('edit')}>
            <Pencil size={14} aria-hidden="true" />{translate('common.edit')}
          </button>
          <button type="button" className="button small" aria-pressed={mode === 'preview'} onClick={() => onModeChange('preview')}>
            <Eye size={14} aria-hidden="true" />{translate('editorShell.preview')}
          </button>
        </div>
      </div>
      {/* プレビューの間も Monaco は消さずに隠す。作り直すと、取り消しの履歴とカーソルの位置が失われるため。 */}
      <div className="editpage__pane" hidden={mode !== 'edit'}>{editor}</div>
      {mode === 'preview' && (
        <div className="editpage__preview" onClick={stayOnEditPage} onAuxClick={stayOnEditPage}>
          <MarkdownView source={body} />
        </div>
      )}
    </div>
  )
}
