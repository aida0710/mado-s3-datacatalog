import { useEffect, useReducer, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { api } from '../lib/api/client'
import type { Tag, TagSearchResult } from '../lib/api/types'
import { encPath, fileLinkToDirRedirect } from '../lib/route'
import { Dialog } from '@mado/design-system/react'
import { TagToggleChips } from './TagToggleChips'
import { TagBadge } from './TagBadge'
import { ImportExportButtons } from './ImportExportButtons'
import { ImportResultNotice } from './ImportResultNotice'
import { describeImportFailure, downloadJson, type ImportMode, type ImportResult, type ImportSummary } from '../lib/jsonFile'
import {
  assignmentTargetUri, checkAssignmentTargets, parseAssignmentTarget, type AssignmentTarget,
} from '../lib/assignmentTargets'
import { buildTagAssignmentsExport, readTagAssignmentsExport, targetKindOf } from '../lib/tagAssignmentsFile'
import { usePendingQuestion } from '../lib/usePendingQuestion'
import { useHasPermission } from '../lib/useHasPermission'
import { localizeMessage } from '../i18n/localizeMessage'
import { TranslatedMessage } from '../i18n/TranslatedMessage'
import { useLocale } from '../i18n/useLocale'
import { translate } from '../i18n/translate'

interface Props {
  connectionId: string
}

type Hit = TagSearchResult[number]

/** タグ検索の結果の 1 行。API は「タグ × 場所」の組で返すので、場所ごとにまとめて付いたタグを並べる。 */
interface TaggedLocation {
  bucket: string
  kind: Hit['kind']
  path: string
  tagIds: string[]
}

/** 同じ場所に選んだタグが複数付いていても 1 行にする。並びは API の順 (バケット・パス) のまま。 */
function groupHitsByLocation(hits: TagSearchResult): TaggedLocation[] {
  const byLocation = new Map<string, TaggedLocation>()
  for (const hit of hits) {
    const key = JSON.stringify([hit.bucket, hit.kind, hit.path])
    const location = byLocation.get(key)
    if (location) location.tagIds.push(hit.tagId)
    else byLocation.set(key, { bucket: hit.bucket, kind: hit.kind, path: hit.path, tagIds: [hit.tagId] })
  }
  return [...byLocation.values()]
}

function hrefFor(connectionId: string, hit: Pick<Hit, 'bucket' | 'kind' | 'path'>): string {
  if (hit.kind === 'bucket') {
    return `/storage/${encodeURIComponent(connectionId)}/${encodeURIComponent(hit.bucket)}/`
  }
  if (hit.kind === 'prefix') {
    return `/storage/${encodeURIComponent(connectionId)}/${encodeURIComponent(hit.bucket)}/${encPath(hit.path)}`
  }
  return fileLinkToDirRedirect(connectionId, hit.bucket, hit.path)
}

// hits/loading/error は useReducer で持つ。useState のセッターを useEffect 内で
// 直接呼ぶと react-hooks/set-state-in-effect (eslint) に引っかかるが、
// useReducer の dispatch はこのルールの対象外 (ReadmeSearchPanel と同じ既存パターン)。
interface SearchState {
  hits: TagSearchResult | null
  loading: boolean
  error: string | null
}

type SearchAction =
  | { type: 'idle' }
  | { type: 'start' }
  | { type: 'ok'; hits: TagSearchResult }
  | { type: 'err'; error: string }

const initialSearch: SearchState = { hits: null, loading: false, error: null }

function searchReducer(s: SearchState, a: SearchAction): SearchState {
  switch (a.type) {
    case 'idle':
      return initialSearch
    case 'start':
      return { ...s, loading: true, error: null }
    case 'ok':
      return { ...s, hits: a.hits, loading: false }
    case 'err':
      return { ...s, error: a.error, loading: false }
  }
}

/**
 * 結果をある場所の配下に絞るとき (URL の ?bucket=&prefix=)。一覧のタグの絞り込みは表示中のページしか見ないので、
 * ディレクトリ全体を探すときはここへ移ってくる。タグ検索の API は接続全体を返すので、画面で絞る。
 */
interface SearchScope {
  bucket: string
  /** '' ならバケット全体。それ以外は '/' で終わるディレクトリ。 */
  prefix: string
}

function readSearchScope(params: URLSearchParams): SearchScope | null {
  const bucket = params.get('bucket')
  return bucket ? { bucket, prefix: params.get('prefix') ?? '' } : null
}

function isInScope(location: TaggedLocation, scope: SearchScope): boolean {
  return location.bucket === scope.bucket && location.path.startsWith(scope.prefix)
}

const KIND_LABEL: Record<Hit['kind'], string> = {
  get bucket() { return translate('common.bucket') }, get prefix() { return translate('common.directory') }, get file() { return translate('tagSearchView.file') },
}

// タグ検索。Storage (バケット一覧) からリンクで開く独立したビュー。
//
// もとはバケット一覧の上に畳んだパネルとして置いていたが、README 検索 /
// S3 パス貼付と並んで一覧の前に積み上がり、ページが混み合っていた。
// 選んだタグのいずれかが付いた bucket/ディレクトリ/ファイルを列挙する (OR)。
export function TagSearchView({ connectionId }: Props) {
  useLocale()
  const [allTags, setAllTags] = useState<Tag[]>([])
  const [selected, setSelected] = useState<Set<string>>(() => new Set())
  const [search, dispatch] = useReducer(searchReducer, initialSearch)
  const { hits, loading, error } = search
  const [searchParams, setSearchParams] = useSearchParams()
  const scope = readSearchScope(searchParams)
  const locations = hits === null ? null
    : groupHitsByLocation(hits).filter(location => scope === null || isInScope(location, scope))
  const [importResult, setImportResult] = useState<ImportResult | null>(null)
  // 割り当ての取り込み (割り当てを足し、足りないタグを作る) とタグの作成は tags:write。置き換えで外すのは tags:delete だが、
  // ユーザーのロールはどちらも content:write でまとめて持つので、置き換えだけを分けて隠さない。
  const canWriteTags = useHasPermission('tags:write')
  // 選んだタグを先頭に寄せる。タグが多いとチップが何行にも折り返し、何で絞っているかが見えなくなるため。
  const chipTags = [...allTags.filter(tag => selected.has(tag.id)), ...allTags.filter(tag => !selected.has(tag.id))]

  useEffect(() => {
    api.tags().then(setAllTags).catch(() => {})
  }, [connectionId])

  useEffect(() => {
    if (selected.size === 0) {
      dispatch({ type: 'idle' })
      return
    }
    let cancelled = false
    dispatch({ type: 'start' })
    api.tagSearch(connectionId, [...selected])
      .then(r => { if (!cancelled) dispatch({ type: 'ok', hits: r }) })
      .catch((e: Error) => { if (!cancelled) dispatch({ type: 'err', error: e.message }) })
    return () => { cancelled = true }
  }, [connectionId, selected])

  // 取り込みの途中の確認 (取り込み先に無いタグを作るか、接続に無い対象にも入れるか)。
  const missingTagsQuestion = usePendingQuestion<string[]>()
  const missingTargetsQuestion = usePendingQuestion<string[]>()
  // 取り込む前に対象を確かめている間の進み具合。
  const [targetCheckProgress, setTargetCheckProgress] = useState<{ checked: number; total: number } | null>(null)

  const handleExport = async () => {
    // tagSearch に全タグ ID を渡すと接続内の全割り当てが返る。
    const hits = allTags.length === 0 ? [] : await api.tagSearch(connectionId, allTags.map(t => t.id))
    downloadJson('mado-tag-assignments.json', buildTagAssignmentsExport(allTags, hits))
  }

  const handleImport = async (data: unknown, mode: ImportMode): Promise<ImportSummary> => {
    const d = readTagAssignmentsExport(data)

    // 名前 → タグ。取り込み先に無い名前は、作ってよいか聞いてから作る。
    let byName = new Map(allTags.map(t => [t.name, t]))
    const wantedTagNames = [...new Set(d.assignments.map(a => a?.tag).filter((n): n is string => typeof n === 'string'))]
    const missing = wantedTagNames.filter(n => !byName.has(n))
    const summary: ImportSummary = { added: 0, skipped: 0, removed: 0, failed: [] }

    if (missing.length > 0) {
      const create = await missingTagsQuestion.ask(missing)
      if (!create) {
        // 作らない場合、そのタグの割り当ては入れられないので失敗として数える。
        summary.failed.push(translate('tagSearchView.unregisteredTags', { value0: missing.join(', ') }))
      } else {
        const colorOf = new Map((d.tags ?? []).map(t => [t.name, t.color]))
        for (const name of missing) {
          try {
            const created = await api.createTag({ name, color: colorOf.get(name) ?? '#8e887b' })
            byName = new Map(byName).set(name, created)
          } catch (e) {
            summary.failed.push(describeImportFailure(name, e))
          }
        }
        // タグの一覧は開いたときに 1 回しか読まないので、作ったタグはページを読み直すまでチップに出なかった。
        // 取り込んだ割り当てをすぐ絞り込めるよう、一覧を読み直す (並びはサーバーの名前順に合わせる)。
        api.tags().then(setAllTags).catch(() => {})
      }
    }

    const assignments = d.assignments.map(a => ({
      label: String(a?.target),
      tag: typeof a?.tag === 'string' ? byName.get(a.tag) : undefined,
      target: parseAssignmentTarget(a?.target),
    }))
    const keyOf = (tagId: string, target: AssignmentTarget) => `${tagId}|${assignmentTargetUri(target)}`

    // 既存の割り当てはスキップする。PUT 自体は冪等 (ON CONFLICT DO NOTHING)
    // だが、「何件が新規だったか」を出したいのでこちら側でも見る。
    const known = [...byName.values()]
    const current = known.length === 0 ? [] : await api.tagSearch(connectionId, known.map(t => t.id))
    const existing = new Set(current.map(h => keyOf(h.tagId, h)))

    // 新しく入れる割り当ての対象が接続にあるかを、何かを変える前に確かめる。
    const newTargets = new Map<string, AssignmentTarget>()
    for (const { tag, target } of assignments) {
      if (tag && target && !existing.has(keyOf(tag.id, target))) newTargets.set(assignmentTargetUri(target), target)
    }
    const notImported = new Map<string, string>()
    setTargetCheckProgress({ checked: 0, total: newTargets.size })
    try {
      const check = await checkAssignmentTargets({
        connectionId,
        targets: [...newTargets.values()],
        onProgress: checked => setTargetCheckProgress({ checked, total: newTargets.size }),
      })
      for (const { target, reason } of check.unverified) notImported.set(assignmentTargetUri(target), reason)
      const missingUris = check.missing.map(assignmentTargetUri)
      if (missingUris.length > 0 && !(await missingTargetsQuestion.ask(missingUris))) {
        for (const uri of missingUris) notImported.set(uri, translate('tagSearchView.notFoundInThisConnection'))
      }
    } finally {
      setTargetCheckProgress(null)
    }

    // 置き換え = 同期。ファイルに無い割り当てを外す。消えるのは
    // storage_tag_assignments の行だけで、タグ定義そのものは残る。
    if (mode === 'replace') {
      const wantedKeys = new Set(assignments.flatMap(({ tag, target }) => tag && target ? [keyOf(tag.id, target)] : []))
      for (const h of current) {
        const k = keyOf(h.tagId, h)
        if (wantedKeys.has(k)) continue
        try {
          await api.unassignTag({ connectionId, bucket: h.bucket, kind: h.kind, path: h.path, tagId: h.tagId })
          summary.removed = (summary.removed ?? 0) + 1
          existing.delete(k)
        } catch (e) {
          summary.failed.push(describeImportFailure(assignmentTargetUri(h), e))
        }
      }
    }

    for (const { label, tag, target } of assignments) {
      if (!target) {
        summary.failed.push(translate('tagSearchView.someItemsCannotBeReadAsTargets', { value0: label }))
        continue
      }
      if (!tag) { summary.skipped++; continue }
      if (existing.has(keyOf(tag.id, target))) { summary.skipped++; continue }
      const notImportedReason = notImported.get(assignmentTargetUri(target))
      if (notImportedReason !== undefined) {
        summary.failed.push(describeImportFailure(assignmentTargetUri(target), notImportedReason))
        continue
      }
      try {
        await api.assignTag({ connectionId, bucket: target.bucket, kind: targetKindOf(target.path), path: target.path, tagId: tag.id })
        summary.added++
      } catch (e) {
        summary.failed.push(describeImportFailure(label, e))
      }
    }
    return summary
  }

  const toggle = (tagId: string) => {
    setSelected(prev => {
      const next = new Set(prev)
      if (next.has(tagId)) next.delete(tagId); else next.add(tagId)
      return next
    })
  }

  return (
    <section className="tag-search">
      {/* 一覧の上の帯と同じ形: 左にタグの選択、右に割り当ての入出力。 */}
      <div className="toolbar">
        {allTags.length > 0 && (
          <div className="toolbar-item tag-search-chips">
            <TagToggleChips
              tags={chipTags} selected={selected} onToggle={toggle} onClear={() => setSelected(new Set())}
            />
            {loading && <span className="muted">{translate('common.searching')}</span>}
          </div>
        )}
        <div className="toolbar-item storage-toolbar-end">
          <ImportExportButtons
            what={translate('tagSearchView.tagAssignments')}
            onExport={() => { void handleExport() }}
            onImport={canWriteTags ? handleImport : undefined}
            // 中身を確かめるには対象の一覧を読むので、ここでは種類だけを確かめ、件数は出さない。
            inspectFile={data => { readTagAssignmentsExport(data); return null }}
            onResult={setImportResult}
            onDone={() => setSelected(new Set(selected))}
          />
        </div>
      </div>
      {importResult && <ImportResultNotice result={importResult} onDismiss={() => setImportResult(null)} />}

      {scope && (
        <p className="tag-search-scope">
          <span>{translate('tagSearchView.showingOnlyUnder', { value0: assignmentTargetUri({ bucket: scope.bucket, path: scope.prefix }) })}</span>
          <button
            type="button"
            className="button small"
            onClick={() => setSearchParams(current => {
              const next = new URLSearchParams(current)
              next.delete('bucket')
              next.delete('prefix')
              return next
            })}
          >
            {translate('tagSearchView.showWholeConnection')}
          </button>
        </p>
      )}

      {targetCheckProgress && (
        <p className="muted tag-search-progress" role="status">
          {translate('tagSearchView.checkingTargets', { value0: targetCheckProgress.checked, value1: targetCheckProgress.total })}
        </p>
      )}

      {missingTargetsQuestion.question && (
        <Dialog
          title={translate('tagSearchView.someTargetsAreNotInThisConnection')}
          onClose={() => missingTargetsQuestion.answer(false)}
          closeLabel={translate('common.close')}
          narrowLayout="sheet"
          footer={(
            <>
              <button type="button" className="button" onClick={() => missingTargetsQuestion.answer(false)}>{translate('tagSearchView.skipMissingTargets')}</button>
              <button type="button" className="button primary" onClick={() => missingTargetsQuestion.answer(true)}>{translate('tagSearchView.importMissingTargetsToo')}</button>
            </>
          )}
        >
          <div className="dialog-body">
            <p className="tag-search-prompt">
              {translate('tagSearchView.theseTargetsWereNotFoundInThisConnection', { value0: missingTargetsQuestion.question.length })}</p>
            <ul className="tag-search-missing-targets">
              {missingTargetsQuestion.question.map(uri => <li key={uri} className="mono">{uri}</li>)}
            </ul>
          </div>
        </Dialog>
      )}

      {missingTagsQuestion.question && (
        <Dialog
          title={translate('tagSearchView.someTagsAreNotRegistered')}
          subtitle={missingTagsQuestion.question.join(' / ')}
          onClose={() => missingTagsQuestion.answer(false)}
          closeLabel={translate('common.close')}
          narrowLayout="sheet"
          footer={(
            <>
              <button type="button" className="button" onClick={() => missingTagsQuestion.answer(false)}>{translate('tagSearchView.skipCreatingTags')}</button>
              <button type="button" className="button primary" onClick={() => missingTagsQuestion.answer(true)}>{translate('tagSearchView.createTagsAndImport')}</button>
            </>
          )}
        >
          <div className="dialog-body">
            <p className="tag-search-prompt">
              {translate('tagSearchView.creatingTagsRegistersThemBeforeImportingAssignmentsIf')}</p>
          </div>
        </Dialog>
      )}

      {allTags.length === 0 ? (
        <p className="state-message">
          {/* タグを作れない人には、自分では作れない Settings へ案内しない。 */}
          {canWriteTags
            ? <span><TranslatedMessage message="common.createTagsInSettings" values={{ value0: <Link to="/settings/features">{translate('section.settings')}</Link> }} /></span>
            : translate('common.noTagsYet')}
        </p>
      ) : (
        <>
          {error && <p className="notice error">{localizeMessage(error)}</p>}

          {selected.size === 0 && !error && (
            <p className="state-message">{translate('tagSearchView.selectATagToListItsLocations')}</p>
          )}

          {locations !== null && locations.length === 0 && !loading && !error && (
            <p className="state-message">
              {scope ? translate('tagSearchView.noMatchesUnderThisLocation') : translate('tagSearchView.noMatchesInThisConnection')}
            </p>
          )}

          {locations !== null && locations.length > 0 && (
            <div>
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th scope="col">{translate('tagSearchView.location')}</th>
                      <th scope="col">{translate('tagSearchView.tags')}</th>
                      <th scope="col" className="tag-search-kind">{translate('tagSearchView.type')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {locations.map(location => (
                      <tr key={JSON.stringify([location.bucket, location.kind, location.path])}>
                        <td>
                          <Link to={hrefFor(connectionId, location)} className="tag-search-path">
                            <span className="muted">{location.bucket}/</span>
                            <span>{location.kind === 'bucket' ? translate('common.bucketRoot') : location.path}</span>
                          </Link>
                        </td>
                        <td>
                          {/* 行ごとに並びが変わらないよう、タグの一覧 (名前順) の順に出す。 */}
                          <span className="tag-search-tags">
                            {allTags.filter(tag => location.tagIds.includes(tag.id)).map(tag => <TagBadge key={tag.id} tag={tag} />)}
                          </span>
                        </td>
                        <td className="tag-search-kind">{KIND_LABEL[location.kind]}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="table-footer">
                <span>{locations.length} {translate('common.items', { count: locations.length })}</span>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  )
}
