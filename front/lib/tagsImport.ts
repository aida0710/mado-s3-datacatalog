import type { z } from 'zod'
import { api } from './api/client'
import type { TagWithUsage } from '../../api/shared/schemas/tag-settings'
import { describeImportFailure, type ImportMode, type ImportPreview, type ImportPreviews, type ImportSummary } from './jsonFile'
import { translate } from '../i18n/translate'

// タグの定義のエクスポートファイルと、その取り込みの計画・実行。
// 取り込み方法のダイアログに出す件数と、実際に取り込む内容は、同じ計画から作る。

type Tag = z.infer<typeof TagWithUsage>

// エクスポート形式。id は書き出さない — インポート先で採番するため
// (id は nanoid で、環境をまたいで意味を持たない)。同一性は name で見る。
export interface TagsExport {
  mado: 'tags'
  version: 1
  tags: Array<{ name: string; color: string }>
}

/** 一覧のタグを、取り込み直せる形に書き出す。 */
export function buildTagsExport(tags: Tag[]): TagsExport {
  return { mado: 'tags', version: 1, tags: tags.map(tag => ({ name: tag.name, color: tag.color })) }
}

/** 読み込んだ JSON がタグのエクスポートファイルか確かめ、タグの項目を返す。違えば Error を投げる。 */
export function readTagsExportEntries(data: unknown): unknown[] {
  const file = data as Partial<TagsExport> | null
  if (file?.mado !== 'tags' || !Array.isArray(file.tags)) {
    throw new Error(translate('tagsSettings.thisIsNotAMadoTagExportFile'))
  }
  return file.tags
}

/** ファイルのタグの項目を、どう扱うかに分けたもの。 */
export interface TagsImportPlan {
  create: Array<{ name: string; color: string }>
  /** 同じ名前のタグが既にあるので作らない。色だけ違っても上書きしない (既存の割り当ての見た目が黙って変わるため)。 */
  skipped: string[]
  /** 置き換えで消すタグ (ファイルに名前が無いもの)。 */
  remove: Tag[]
  /** 名前か色が文字列でない項目。 */
  rejected: string[]
}

function isTagEntry(raw: unknown): raw is { name: string; color: string } {
  const entry = raw as { name?: unknown; color?: unknown } | null
  return typeof entry?.name === 'string' && typeof entry.color === 'string'
}

/** ファイルの項目と今のタグから、取り込み方法に応じた計画を立てる。 */
export function planTagsImport(
  { entries, existing, mode }: { entries: unknown[]; existing: Tag[]; mode: ImportMode },
): TagsImportPlan {
  // 置き換えでも、ファイルに名前が載っているタグは (色が壊れた項目でも) 消さない。
  const namesInFile = new Set(entries.map(raw => (raw as { name?: unknown } | null)?.name).filter(name => typeof name === 'string'))
  const remove = mode === 'replace' ? existing.filter(tag => !namesInFile.has(tag.name)) : []
  const remaining = new Set(existing.filter(tag => !remove.includes(tag)).map(tag => tag.name))

  const plan: TagsImportPlan = { create: [], skipped: [], remove, rejected: [] }
  for (const raw of entries) {
    if (!isTagEntry(raw)) {
      plan.rejected.push(translate('tagsSettings.someItemsHaveNonStringNameOrColor'))
      continue
    }
    if (remaining.has(raw.name)) {
      plan.skipped.push(raw.name)
      continue
    }
    remaining.add(raw.name)
    plan.create.push({ name: raw.name, color: raw.color })
  }
  return plan
}

function toPreview(plan: TagsImportPlan): ImportPreview {
  return {
    added: plan.create.map(tag => tag.name),
    skipped: plan.skipped,
    removed: plan.remove.map(tag => tag.name),
  }
}

/** 取り込み方法のダイアログに出す、方法ごとの行き先。 */
export function previewTagsImport(entries: unknown[], existing: Tag[]): ImportPreviews {
  const append = planTagsImport({ entries, existing, mode: 'append' })
  const replace = planTagsImport({ entries, existing, mode: 'replace' })
  // 置き換えで消すのはファイルに名前の無いタグだけで、ファイルの項目の扱いはどちらの方法でも同じ。
  return { append: toPreview(append), replace: toPreview(replace), rejected: append.rejected }
}

/** 計画どおりに消して作る。1 件ずつ API を呼び、失敗しても残りを続けて、件数をまとめる。 */
export async function runTagsImport(plan: TagsImportPlan): Promise<ImportSummary> {
  const summary: ImportSummary = { added: 0, skipped: plan.skipped.length, removed: 0, failed: [...plan.rejected] }
  // 置き換え = 同期。ファイルに無いタグを消す。タグを消すと storage_tag_assignments の CASCADE で
  // そのタグの割り当ても一緒に消える (呼び出し側で警告を出している)。
  for (const tag of plan.remove) {
    try {
      await api.deleteTag(tag.id)
      summary.removed = (summary.removed ?? 0) + 1
    } catch (error) {
      summary.failed.push(describeImportFailure(tag.name, error))
    }
  }
  for (const tag of plan.create) {
    try {
      await api.createTag(tag)
      summary.added++
    } catch (error) {
      summary.failed.push(describeImportFailure(tag.name, error))
    }
  }
  return summary
}
