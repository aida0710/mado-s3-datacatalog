import type { Tag, TagSearchResult } from './api/types'
import { assignmentTargetUri } from './assignmentTargets'
import { translate } from '../i18n/translate'

// 「どの場所にどのタグが付いているか」の入出力形式。
//
// タグは id ではなく name で参照する。id は環境ごとの nanoid で、またいで
// 意味を持たないため。対象は `s3://bucket/key` の 1 本のフルパスで書く
// バケット直下は `s3://bucket/`、
// ディレクトリは末尾スラッシュ付き、ファイルは無し — kind はパスから決まる
// ので別フィールドにしない。
//
// tags には使われているタグの定義 (name + color) を同梱する。取り込み先に
// 無いタグを作り直せるようにするため。
export interface TagAssignmentsExport {
  mado: 'tag-assignments'
  version: 1
  tags: Array<{ name: string; color: string }>
  assignments: Array<{ tag: string; target: string }>
}

/** 接続の全割り当て (全タグでのタグ検索の結果) を、取り込み直せる形に書き出す。 */
export function buildTagAssignmentsExport(allTags: Tag[], hits: TagSearchResult): TagAssignmentsExport {
  const byId = new Map(allTags.map(tag => [tag.id, tag]))
  const usedIds = new Set(hits.map(hit => hit.tagId))
  return {
    mado: 'tag-assignments',
    version: 1,
    tags: allTags.filter(tag => usedIds.has(tag.id)).map(tag => ({ name: tag.name, color: tag.color })),
    assignments: hits.map(hit => ({ tag: byId.get(hit.tagId)?.name ?? hit.tagId, target: assignmentTargetUri(hit) })),
  }
}

/** 読み込んだファイル。項目の中身 (タグ名・対象の書き方) は取り込むときに 1 件ずつ確かめるので、欠けていてもよい。 */
export type TagAssignmentsFile = Partial<TagAssignmentsExport> & Pick<TagAssignmentsExport, 'assignments'>

/** 読み込んだ JSON がタグ割り当てのエクスポートファイルか確かめて返す。違えば Error を投げる。 */
export function readTagAssignmentsExport(data: unknown): TagAssignmentsFile {
  const file = data as Partial<TagAssignmentsExport> | null
  if (file?.mado !== 'tag-assignments' || file.version !== 1 || !Array.isArray(file.assignments)) {
    throw new Error(translate('tagSearchView.thisIsNotAMadoTagAssignmentExport'))
  }
  return { ...file, assignments: file.assignments }
}

// パスから対象種別を決める (nodeKind と同じ規約。TargetKind 名に合わせて
// directory ではなく prefix を返す)。
export function targetKindOf(path: string): 'bucket' | 'prefix' | 'file' {
  if (path === '') return 'bucket'
  return path.endsWith('/') ? 'prefix' : 'file'
}
