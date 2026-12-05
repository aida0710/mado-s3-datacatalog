import { useId, useMemo } from 'react'
import { CODE_LANGUAGES, highlightCode, type CodeLanguage } from '@mado/design-system/code'
import type { CodeLanguageState } from '@mado/design-system/react'
import { codeLanguageName } from '../lib/codeLanguage'
import { useLocale } from '../i18n/useLocale'
import { translate } from '../i18n/translate'

/**
 * 形式に合わせて色を付けたテキスト (@mado/design-system の code.css)。どちらのテーマでも
 * 暗い面に置く。className でプレビューごとの高さを足す。wrap のときは長い行を折り返す
 * (既定は折り返さず横にスクロールする)。
 */
export function CodeView({ text, language, className, wrap = false }: {
  text: string
  language: CodeLanguage
  className?: string
  wrap?: boolean
}) {
  const html = useMemo(() => highlightCode(text, language), [text, language])
  return (
    <pre className={className ? `code-view ${className}` : 'code-view'} data-wrap={wrap ? 'true' : undefined}>
      {/* highlightCode は文字を逃がしてあり、足すのは色のための span だけ。 */}
      <code dangerouslySetInnerHTML={{ __html: html }} />
    </pre>
  )
}

/**
 * プレビューの帯に置く「表示形式」の選択欄。自動のときは推測した形式を括弧に出す。
 * labelHidden は「表示形式」の文字を読み上げだけに残す (帯を 1 行に並べきれない幅)。選択欄の値で形式は分かる。
 */
export function CodeFormatSelect({ code, labelHidden = false }: { code: CodeLanguageState; labelHidden?: boolean }) {
  useLocale()
  const id = useId()
  return (
    <label className="code-format" htmlFor={id}>
      <span className={labelHidden ? 'sr-only' : undefined}>{translate('codeView.format')}</span><select id={id} value={code.choice} onChange={event => code.setChoice(event.target.value as CodeLanguageState['choice'])}>
        <option value="auto">{translate('codeView.auto', { value0: codeLanguageName(code.detected) })}</option>
        {CODE_LANGUAGES.map(language => (
          <option key={language.id} value={language.id}>
            {codeLanguageName(language.id)}
          </option>
        ))}
      </select>
    </label>
  )
}
