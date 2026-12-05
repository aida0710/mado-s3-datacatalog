import { useEffect, useReducer, useState } from 'react'
import { Plus } from 'lucide-react'
import type { z } from 'zod'
import { api } from '../lib/api/client'
import { tagSettingsClient } from '../lib/api/tag-settings-client'
import type { TagWithUsage } from '../../api/shared/schemas/tag-settings'
import { DeleteConfirmDialog } from './DeleteConfirmDialog'
import { TagBadge } from './TagBadge'
import { TagForm } from './TagForm'
import { ImportExportButtons } from './ImportExportButtons'
import { ImportResultNotice } from './ImportResultNotice'
import { ViewOnlyNote } from './PermissionNotice'
import { SettingsSectionHeader } from './SettingsSectionHeader'
import { downloadJson, type ImportMode, type ImportResult } from '../lib/jsonFile'
import { buildTagsExport, planTagsImport, previewTagsImport, readTagsExportEntries, runTagsImport } from '../lib/tagsImport'
import { useHasPermission } from '../lib/useHasPermission'
import { localizeMessage } from '../i18n/localizeMessage'
import { getIntlLocale } from '../i18n/locale'
import { useLocale } from '../i18n/useLocale'
import { translate } from '../i18n/translate'

type Tag = z.infer<typeof TagWithUsage>

/** 新しいタグの色の初期値。どの候補にも寄らない灰色にして、選び直す前提にする。 */
const NEW_TAG_COLOR = '#888888'

interface State {
  tags: Tag[]
  loading: boolean
  error: string | null
  adding: boolean
  editing: Tag | null
  deleting: Tag | null
}

type Action =
  | { type: 'loadOk'; tags: Tag[] }
  | { type: 'loadErr'; error: string }
  | { type: 'openAdd' }
  | { type: 'openEdit'; tag: Tag }
  | { type: 'openDelete'; tag: Tag }
  | { type: 'closeModal' }

const initial: State = { tags: [], loading: true, error: null, adding: false, editing: null, deleting: null }

function reducer(s: State, a: Action): State {
  switch (a.type) {
    case 'loadOk':    return { ...s, loading: false, tags: a.tags }
    case 'loadErr':   return { ...s, loading: false, error: a.error }
    case 'openAdd':   return { ...s, adding: true }
    case 'openEdit':  return { ...s, editing: a.tag }
    case 'openDelete':return { ...s, deleting: a.tag }
    case 'closeModal':return { ...s, adding: false, editing: null, deleting: null }
  }
}

function DeleteConfirm({
  tag, onConfirm, onCancel,
}: { tag: Tag; onConfirm: () => Promise<void>; onCancel: () => void }) {
  useLocale()
  return (
    <DeleteConfirmDialog
      title={translate('common.deleteTag')}
      onConfirm={onConfirm}
      onCancel={onCancel}
    >
      {tag.assignment_count > 0
        ? translate('tagsSettings.confirmDeletionOfAssignedTag', { value0: tag.name, value1: tag.assignment_count, count: tag.assignment_count })
        : translate('tagsSettings.confirmDeletionOfUnusedTag', { value0: tag.name })}
    </DeleteConfirmDialog>
  )
}

export function TagsSettings() {
  useLocale()
  const [state, dispatch] = useReducer(reducer, initial)
  const { tags, loading, error, adding, editing, deleting } = state
  const [importResult, setImportResult] = useState<ImportResult | null>(null)
  // 追加・変更と取り込みは tags:write、削除は tags:delete (API の検査と同じ)。書き出しは読めれば出せる。
  const canWrite = useHasPermission('tags:write')
  const canDelete = useHasPermission('tags:delete')

  const refresh = () => {
    tagSettingsClient.tagsWithUsage()
      .then(tags => dispatch({ type: 'loadOk', tags }))
      .catch((e: Error) => dispatch({ type: 'loadErr', error: e.message }))
  }
  useEffect(() => { refresh() }, [])

  const handleExport = () => downloadJson('mado-tags.json', buildTagsExport(tags))

  const handleImport = (data: unknown, mode: ImportMode) =>
    runTagsImport(planTagsImport({ entries: readTagsExportEntries(data), existing: tags, mode }))

  return (
    <section className="settings-column">
      <SettingsSectionHeader
        title={translate('tagsSettings.manageTags')}
        actions={
          <>
            <ImportExportButtons
              what={translate('tagsSettings.importTarget')}
              replaceWarning={translate('tagsSettings.assignmentsToDeletedTagsAreRemovedAutomaticallyCascading')}
              onExport={handleExport}
              onImport={canWrite ? handleImport : undefined}
              inspectFile={data => previewTagsImport(readTagsExportEntries(data), tags)}
              onResult={setImportResult}
              onDone={refresh}
            />
            {canWrite && (
              <button type="button" className="button primary small" onClick={() => dispatch({ type: 'openAdd' })}>
                <Plus size={14} aria-hidden="true" />
                {translate('common.add')}</button>
            )}
          </>
        }
      />
      {!canWrite && <ViewOnlyNote permission="tags:write" />}
      {importResult && <ImportResultNotice result={importResult} onDismiss={() => setImportResult(null)} />}

      {loading && <p className="muted">{translate('common.loading')}</p>}
      {error && <p className="notice error">{localizeMessage(error)}</p>}

      {!loading && tags.length === 0 && (
        <p className="state-message">{translate('common.noTagsYet')}</p>
      )}

      {tags.length > 0 && (
        <div className="table-scroll">
          <table className="tags-table">
            <thead>
              <tr>
                <th scope="col">{translate('tagsSettings.tags')}</th>
                <th scope="col" className="tags-table__count">{translate('tagsSettings.assignments')}</th>
                {(canWrite || canDelete) && (
                  <th scope="col" className="row-actions"><span className="sr-only">{translate('common.actions')}</span></th>
                )}
              </tr>
            </thead>
            <tbody>
              {tags.map(tag => (
                <tr key={tag.id}>
                  <td><TagBadge tag={tag} /></td>
                  <td className="tags-table__count">{tag.assignment_count.toLocaleString(getIntlLocale())}</td>
                  {(canWrite || canDelete) && (
                    <td className="row-actions">
                      <span className="row-actions__buttons">
                        {canWrite && (
                          <button type="button" className="button small" onClick={() => dispatch({ type: 'openEdit', tag })}>
                            {translate('common.edit')}</button>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            className="button small danger"
                            aria-label={translate('tagsSettings.delete', { value0: tag.name })}
                            onClick={() => dispatch({ type: 'openDelete', tag })}
                          >
                            {translate('common.delete')}</button>
                        )}
                      </span>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {adding && (
        <TagForm
          title={translate('tagsSettings.addTag')}
          initialValue={{ name: '', color: NEW_TAG_COLOR }}
          otherTagNames={tags.map(tag => tag.name)}
          onSubmit={async v => { await api.createTag(v); dispatch({ type: 'closeModal' }); refresh() }}
          onCancel={() => dispatch({ type: 'closeModal' })}
        />
      )}
      {editing && (
        <TagForm
          title={translate('tagsSettings.changeTag')}
          initialValue={{ name: editing.name, color: editing.color }}
          otherTagNames={tags.filter(tag => tag.id !== editing.id).map(tag => tag.name)}
          onSubmit={async v => { await api.updateTag(editing.id, v); dispatch({ type: 'closeModal' }); refresh() }}
          onCancel={() => dispatch({ type: 'closeModal' })}
        />
      )}
      {deleting && (
        <DeleteConfirm
          tag={deleting}
          onConfirm={async () => { await api.deleteTag(deleting.id); dispatch({ type: 'closeModal' }); refresh() }}
          onCancel={() => dispatch({ type: 'closeModal' })}
        />
      )}
    </section>
  )
}
