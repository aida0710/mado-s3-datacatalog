// `/storage/:connectionId/edit-readme/:bucket/*` — 任意 prefix の README を Monaco で編集する
// 2-pane ページ。左ペインに「現在 prefix の直下のファイル/ディレクトリ」を出し、
// 行クリックで Monaco の現在カーソル位置に README からの相対リンク `[name](./path)` を挿入する。
//
// `?version=<履歴の id>` 付きで開くと、そのバージョンの本文から編集を始める (履歴のダイアログの
// 「このバージョンを編集に読み込む」)。保存するまで README は変わらない。
//
// 保存後は元の StorageBucket ページに戻る。

import { useRef, type ReactNode } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ErrorNotice, LoadingMessage, useQuery } from '@mado/design-system/react'
import { api } from '../lib/api/client'
import { fmtDateTime } from '../lib/format'
import { encPath } from '../lib/route'
import { useCapabilities } from '../lib/useCapabilities'
import { useHasPermission } from '../lib/useHasPermission'
import { canRetryReadmeLoad } from '../components/readmeLoadFailure'
import { useConnection } from '../lib/connectionContext'
import type { Crumb } from '../components/Breadcrumb'
import { EditorPageHeader, EditorShell } from '../components/EditorShell'
import { PermissionRequiredNotice } from '../components/PermissionNotice'
import { InsertableFileList, type InsertableEntry } from '../components/InsertableFileList'
import { linkInsertionText, markdownLink, readmeRelativeHref } from '../lib/readmeLinks'
import {
  MonacoMarkdownEditor,
  type MonacoMarkdownEditorHandle,
} from '../components/MonacoMarkdownEditor'
import { loadFailedMessage } from '../i18n/loadFailedMessage'
import { useLocale } from '../i18n/useLocale'
import { translate } from '../i18n/translate'

interface Props { connectionId: string }

export default function ReadmeEditPage({ connectionId }: Props) {
  useLocale()
  // React Router v7 では splat は params['*'] で取れる。
  const params = useParams<{ bucket: string; '*': string }>()
  const bucket = params.bucket ?? ''
  // URL splat (例: 'docs/sub') を S3 prefix 形式 ('docs/sub/' or '') に正規化。
  const splat = params['*'] ?? ''
  const prefix = splat === '' ? '' : splat.endsWith('/') ? splat : splat + '/'

  const navigate = useNavigate()
  const connection = useConnection()
  const caps = useCapabilities(connectionId)
  // 保存 (PUT) は readmes:write (API の検査と同じ)。接続で編集を許していても、権限が無ければ編集を始めない。
  const canWriteReadme = useHasPermission('readmes:write')
  const canEdit = caps.readmeWrite && canWriteReadme
  const editorRef = useRef<MonacoMarkdownEditorHandle>(null)
  const [searchParams] = useSearchParams()
  const versionParam = searchParams.get('version')
  const versionId = versionParam === null ? null : Number(versionParam)
  const versionIdIsValid = versionId === null || (Number.isSafeInteger(versionId) && versionId > 0)

  // 編集できない (バケットが無い・接続で編集が無効・権限が無い) 間は読まない。
  const readme = useQuery({
    key: bucket && canEdit ? `readme:${connectionId}:${bucket}:${prefix}` : null,
    load: () => {
      // キャッシュ（最大 6 時間前）の本文から編集を始めると、その間にほかの人が保存した
      // 更新を、保存で黙って上書きしてしまう。編集の元は必ずサーバーから取り直す。
      api.invalidateReadme(connectionId, bucket, prefix)
      return api.readme({ connectionId, bucket, prefix })
    },
  })
  const version = useQuery({
    key: bucket && canEdit && versionId !== null && versionIdIsValid ? `readme-version:${connectionId}:${versionId}` : null,
    load: () => api.readmeHistoryVersion(connectionId, versionId ?? 0),
  })

  if (!bucket) {
    return <p className="state-message">{translate('readmeEditPage.noBucketSpecified')}</p>
  }

  // 接続 › バケット › ディレクトリ…。最後が README のあるディレクトリで、押すとそこへ戻る。
  const bucketHref = `/storage/${encodeURIComponent(connectionId)}/${encodeURIComponent(bucket)}/`
  const segments = prefix.split('/').filter(Boolean)
  const crumbs: Crumb[] = [
    { label: connection.name, to: `/storage/${encodeURIComponent(connectionId)}/` },
    { label: bucket, to: bucketHref },
    ...segments.map((segment, index) => ({
      label: segment, to: bucketHref + encPath(segments.slice(0, index + 1).join('/') + '/'),
    })),
  ]
  const title = translate('common.editReadme')
  // README のあるディレクトリの一覧。保存・取り消しのあとと、編集を始められないときに戻る先。
  const directoryHref = bucketHref + encPath(prefix)
  // 編集を始められないときの画面。理由だけだと戻る手段がパンくずしか無いので、一覧へ戻るボタンを添える。
  const blocked = (reason: ReactNode) => (
    <EditorBlockedPage title={title} crumbs={crumbs} directoryHref={directoryHref}>{reason}</EditorBlockedPage>
  )

  // 導線は ReadmeView 側で隠しているが、URL を直に開かれた場合の受け皿。
  // 実際の遮断は API 側 (PUT が 403) が担う。
  if (!canWriteReadme) return blocked(<PermissionRequiredNotice permission="readmes:write" />)
  if (!caps.readmeWrite) {
    return blocked(<p className="state-message">{translate('readmeEditPage.readmeEditingIsDisabledForThisConnection')}</p>)
  }
  if (readme.error) {
    return blocked(
      <ErrorNotice
        message={loadFailedMessage({ subject: 'README', error: readme.error })}
        retry={canRetryReadmeLoad(readme.error) ? readme.reload : undefined}
        retryLabel={translate('common.retry')}
        detail={translate('common.editingIsDisabledUntilTheContentLoadsTo')}
      />,
    )
  }
  // 読み込むバージョンが別の場所の README のものなら、ここで編集を始めない (取り違えて上書きしないため)。
  const versionIsForAnotherReadme = version.value !== undefined
    && (version.value.bucket !== bucket || version.value.prefix !== prefix)
  if (!versionIdIsValid || versionIsForAnotherReadme) {
    return blocked(<p className="notice error" role="alert">{translate('readmeEditPage.theVersionIsNotForThisReadme')}</p>)
  }
  if (version.error) {
    return blocked(
      <ErrorNotice
        message={loadFailedMessage({ subject: translate('readmeEditPage.theVersion'), error: version.error })}
        retry={canRetryReadmeLoad(version.error) ? version.reload : undefined}
        retryLabel={translate('common.retry')}
      />,
    )
  }
  const data = readme.value
  const loadedVersion = version.value
  if (!data || (versionId !== null && !loadedVersion)) {
    return (
      <>
        <EditorPageHeader title={title} crumbs={crumbs} />
        <LoadingMessage label={translate('common.loading')} />
      </>
    )
  }
  const savedBody = data.exists ? data.body : null

  const handleInsert = (entry: InsertableEntry) => {
    const editor = editorRef.current
    if (!editor) return
    // 表示テキスト: ディレクトリには末尾 / を付ける。
    const link = markdownLink(entry.isDir ? `${entry.name}/` : entry.name, readmeRelativeHref(prefix, entry.fullKey))
    editor.insertAtCursor(linkInsertionText(link, editor.isCursorAtLineStart()))
  }

  const goBack = () => navigate(directoryHref)

  return (
    <EditorShell
      title={title}
      crumbs={crumbs}
      savedBody={savedBody}
      initialBody={loadedVersion?.body ?? savedBody ?? ''}
      notice={loadedVersion && translate('readmeEditPage.loadedTheVersionSavedBy', {
        value0: loadedVersion.editor, value1: fmtDateTime(loadedVersion.edited_at),
      })}
      onSave={body =>
        api.putReadme({ connectionId, bucket, prefix, body }).then(() => undefined)
      }
      onSaved={goBack}
      onCancel={goBack}
      leftPane={({ showEditor }) => (
        <InsertableFileList
          connectionId={connectionId}
          bucket={bucket}
          prefix={prefix}
          onInsert={entry => {
            showEditor()
            handleInsert(entry)
          }}
        />
      )}
    >
      {({ body, setBody }) => (
        <MonacoMarkdownEditor
          ref={editorRef}
          value={body}
          onChange={setBody}
          height="100%"
          ariaLabel={translate('readmeEditPage.readmeContentMarkdown')}
        />
      )}
    </EditorShell>
  )
}

/** 編集を始められないときの画面。見出しと理由に、README のあるディレクトリの一覧へ戻るボタンを添える。 */
function EditorBlockedPage({ title, crumbs, directoryHref, children }: {
  title: string
  crumbs: Crumb[]
  directoryHref: string
  children: ReactNode
}) {
  useLocale()
  return (
    <>
      <EditorPageHeader title={title} crumbs={crumbs} />
      {children}
      <p>
        <Link className="button" to={directoryHref}>{translate('readmeEditPage.backToList')}</Link>
      </p>
    </>
  )
}
