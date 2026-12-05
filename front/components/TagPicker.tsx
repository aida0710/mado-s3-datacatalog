import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../lib/api/client'
import type { Tag, TargetKind } from '../lib/api/types'
import { Dialog } from '@mado/design-system/react'
import { TagBadge } from './TagBadge'
import { ViewOnlyNote } from './PermissionNotice'
import { useHasPermission } from '../lib/useHasPermission'
import { localizeMessage } from '../i18n/localizeMessage'
import { TranslatedMessage } from '../i18n/TranslatedMessage'
import { useLocale } from '../i18n/useLocale'
import { translate } from '../i18n/translate'

interface Props {
  connectionId: string
  bucket: string
  kind: TargetKind
  path: string
  label: string
  allTags: Tag[]
  assignedTagIds: string[]
  onChange: (nextAssignedTagIds: string[]) => void
  onClose: () => void
}

// 対象 1 件 (bucket/prefix/file) へのタグ割り当てを編集するダイアログ。
// チェックを切り替えるたびにその場で保存するので、下のボタンは「閉じる」だけ。
// 新規タグの作成はここではできない (Settings の TagsSettings のみ) —
// 一覧作業中に語彙が無秩序に増えるのを防ぐため。
// 付けるのは tags:write、外すのは tags:delete (API の検査と同じ)。権限が無ければ今のタグを見せるだけにする。
export function TagPicker({
  connectionId, bucket, kind, path, label, allTags, assignedTagIds, onChange, onClose,
}: Props) {
  useLocale()
  const [assigned, setAssigned] = useState<Set<string>>(new Set(assignedTagIds))
  const [busyId, setBusyId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const canAssign = useHasPermission('tags:write')
  const canUnassign = useHasPermission('tags:delete')

  const toggle = async (tag: Tag) => {
    const wasAssigned = assigned.has(tag.id)
    setError(null)
    setBusyId(tag.id)
    // 楽観更新。他のタグの操作が並行して進行中でも壊れないよう、
    // 常に最新の状態 (prev) を起点に自分自身のタグだけを変更する。
    // このトグル自身が確定させる結果を settled に控えておき、成功時に
    // そのまま onChange へ渡す (outer の assigned は以降一切読まない)。
    let settled: string[] = []
    setAssigned(prev => {
      const next = new Set(prev)
      if (wasAssigned) next.delete(tag.id); else next.add(tag.id)
      settled = [...next]
      return next
    })
    try {
      const target = { connectionId, bucket, kind, path, tagId: tag.id }
      if (wasAssigned) await api.unassignTag(target)
      else await api.assignTag(target)
      onChange(settled)
    } catch (e) {
      // 失敗時はチェック状態を戻す (楽観更新のロールバック)。
      // outer の assigned は参照せず、最新状態 (prev) に対して
      // 自分自身のタグの変更だけを打ち消す。
      setAssigned(prev => {
        const rolledBack = new Set(prev)
        if (wasAssigned) rolledBack.add(tag.id); else rolledBack.delete(tag.id)
        return rolledBack
      })
      setError((e as Error).message)
    } finally {
      setBusyId(null)
    }
  }

  return (
    <Dialog
      title={translate('tagPicker.assignTags')}
      subtitle={label}
      onClose={onClose}
      // 下の「閉じる」ボタンと読み上げの名前が重ならないよう、×と背景には別の名前を付ける。
      // 名前は題の「タグを付ける」に合わせる (履歴を閉じる・エントリを閉じる と同じ形)。
      closeLabel={translate('tagPicker.closeTagAssignment')}
      narrowLayout="sheet"
      footer={<button type="button" className="button" onClick={onClose}>{translate('common.close')}</button>}
    >
      <div className="dialog-body">
        {!canAssign && !canUnassign && <ViewOnlyNote permission="tags:write" />}
        {allTags.length === 0 ? (
          <p className="muted">
            {/* タグは Settings で作る (tags:write)。作れない人には、開いても何もできない Settings へ案内しない。 */}
            {canAssign
              ? <TranslatedMessage message="common.createTagsInSettings" values={{ value0: <Link to="/settings/features">{translate('section.settings')}</Link> }} />
              : translate('common.noTagsYet')}
          </p>
        ) : (
          <ul className="tag-picker-list">
            {allTags.map(tag => (
              <li key={tag.id}>
                <label className="checkbox-field">
                  <input
                    type="checkbox"
                    aria-label={tag.name}
                    checked={assigned.has(tag.id)}
                    disabled={busyId === tag.id || (assigned.has(tag.id) ? !canUnassign : !canAssign)}
                    onChange={() => toggle(tag)}
                  />
                  <TagBadge tag={tag} />
                </label>
              </li>
            ))}
          </ul>
        )}

        {error && <p className="notice error" aria-live="polite">{localizeMessage(error)}</p>}
      </div>
    </Dialog>
  )
}
