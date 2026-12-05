// Settings でタグを追加・変更するダイアログ。名前の長さと重なりは保存する前に確かめ、
// 色は見本のバッジを見ながら選べるようにする (バッジに出るのは色の点だけなので、点の見え方で選ぶ)。

import { useId, useState } from 'react'
import { Dialog } from '@mado/design-system/react'
import { TAG_NAME_MAX_LENGTH } from '../../api/shared/schemas/tag-settings'
import { TagBadge } from './TagBadge'
import { localizeMessage } from '../i18n/localizeMessage'
import { useLocale } from '../i18n/useLocale'
import { translate } from '../i18n/translate'

/**
 * 色の候補。色相が離れていて小さな点でも見分けられ、明るいテーマの白い地にも暗いテーマの
 * 暗い地にも溶けない中くらいの明るさの 8 色 (赤・橙・黄・緑・青緑・青・紫・灰)。
 */
const TAG_COLOR_PRESETS = ['#d1495b', '#dd6b20', '#d69e2e', '#38a169', '#319795', '#3182ce', '#805ad5', '#718096']

export interface TagFormValue {
  name: string
  color: string
}

interface Props {
  title: string
  initialValue: TagFormValue
  /** ほかのタグの名前。同じ名前で保存しようとしたら、API に送る前に知らせる。 */
  otherTagNames: string[]
  onSubmit: (value: TagFormValue) => Promise<void>
  onCancel: () => void
}

export function TagForm({ title, initialValue, otherTagNames, onSubmit, onCancel }: Props) {
  useLocale()
  const [name, setName] = useState(initialValue.name)
  const [color, setColor] = useState(initialValue.color)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const trimmedName = name.trim()
  const nameId = useId()
  const nameCountId = useId()
  const colorId = useId()

  // 誤りは保存を押したときの内容に対するもの。名前や色を直したら、直したあとも誤りが残って見えないよう消す。
  const changeName = (next: string) => { setName(next); setError(null) }
  const changeColor = (next: string) => { setColor(next); setError(null) }

  const submit = async () => {
    if (!trimmedName) { setError(translate('common.enterAName')); return }
    if (otherTagNames.includes(trimmedName)) {
      setError(translate('tagForm.aTagNamedAlreadyExists', { value0: trimmedName }))
      return
    }
    setSaving(true)
    setError(null)
    try {
      await onSubmit({ name: trimmedName, color })
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog
      title={title}
      onClose={onCancel}
      closeLabel={translate('common.close')}
      dismissible={!saving}
      narrowLayout="sheet"
      footer={
        <>
          <button type="button" className="button" onClick={onCancel} disabled={saving}>{translate('common.cancel')}</button>
          <button type="button" className="button primary" onClick={() => void submit()} disabled={saving}>
            {saving ? translate('common.saving') : translate('common.save')}
          </button>
        </>
      }
    >
      <div className="dialog-body tag-form">
        <div className="field">
          <div className="tag-form__label-row">
            <label htmlFor={nameId}>{translate('common.name')}</label>
            <span id={nameCountId}>{name.length} / {TAG_NAME_MAX_LENGTH}</span>
          </div>
          <input
            id={nameId}
            value={name}
            onChange={e => changeName(e.target.value)}
            maxLength={TAG_NAME_MAX_LENGTH}
            aria-describedby={nameCountId}
            autoComplete="off"
            spellCheck={false}
          />
        </div>
        <div className="field">
          <label htmlFor={colorId}>{translate('tagsSettings.color')}</label>
          <div className="tag-form__colors">
            <input id={colorId} type="color" value={color} onChange={e => changeColor(e.target.value)} />
            {TAG_COLOR_PRESETS.map(preset => (
              <button
                key={preset}
                type="button"
                className="tag-form__preset"
                style={{ backgroundColor: preset }}
                aria-label={translate('tagForm.useColor', { value0: preset })}
                aria-pressed={color.toLowerCase() === preset}
                onClick={() => changeColor(preset)}
              />
            ))}
          </div>
        </div>
        <p className="tag-form__preview">
          <span className="muted">{translate('tagForm.preview')}</span>
          <TagBadge tag={{ name: trimmedName || translate('tagForm.tagName'), color }} />
        </p>
        {error && <p className="notice error" aria-live="polite">{localizeMessage(error)}</p>}
      </div>
    </Dialog>
  )
}
