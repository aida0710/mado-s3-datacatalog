// タグの割り当ての入出力で使う対象 (s3://bucket/path) の読み方と、取り込む前の対象の確かめ方。
//
// 無い対象に割り当てを入れると、タグ検索に出ても開くと見つからない場所が残る。取り込む前に
// 今の接続にあるかを確かめ、無いものは利用者に見せて入れるかを決めてもらう。

import { api } from './api/client'
import { parseS3Path } from './route'

export interface AssignmentTarget {
  bucket: string
  /** '' = バケット、'/' 終わり = ディレクトリ、それ以外 = ファイルのキー。 */
  path: string
}

/** 書き出したファイルの対象の書き方 (s3://bucket/path)。 */
export function assignmentTargetUri(target: AssignmentTarget): string {
  return `s3://${target.bucket}/${target.path}`
}

/**
 * ファイルの target を読む。s3:// で始まるものだけを受け付ける。「bucket/path」のように
 * s3:// の無い書き方は、末尾の / を落としたディレクトリなどの書き誤りと区別できないため。
 */
export function parseAssignmentTarget(target: unknown): AssignmentTarget | null {
  if (typeof target !== 'string' || !/^s3:\/\//i.test(target.trim())) return null
  const parsed = parseS3Path(target)
  return parsed ? { bucket: parsed.bucket, path: parsed.prefix } : null
}

export interface AssignmentTargetCheck {
  /** この接続に無い対象。 */
  missing: AssignmentTarget[]
  /** 一覧の取得に失敗して、あるかどうかを確かめられなかった対象と理由。 */
  unverified: Array<{ target: AssignmentTarget; reason: string }>
}

/**
 * targets が今の接続にあるかを 1 件ずつ確かめる。確かめ終えるたびに onProgress へ数を渡す
 * (上流の一覧は 1 回に数秒かかることがあるので、進み具合を出せるようにする)。
 * バケットの一覧は最初に 1 度だけ読む。
 */
export async function checkAssignmentTargets({ connectionId, targets, onProgress }: {
  connectionId: string
  targets: AssignmentTarget[]
  onProgress: (checkedCount: number) => void
}): Promise<AssignmentTargetCheck> {
  const result: AssignmentTargetCheck = { missing: [], unverified: [] }
  if (targets.length === 0) return result
  const bucketNames = new Set((await api.buckets(connectionId)).buckets.map(bucket => bucket.name))
  for (const [index, target] of targets.entries()) {
    try {
      if (!(await targetExists({ connectionId, target, bucketNames }))) result.missing.push(target)
    } catch (e) {
      result.unverified.push({ target, reason: (e as Error).message })
    }
    onProgress(index + 1)
  }
  return result
}

async function targetExists({ connectionId, target, bucketNames }: {
  connectionId: string
  target: AssignmentTarget
  bucketNames: Set<string>
}): Promise<boolean> {
  if (!bucketNames.has(target.bucket)) return false
  if (target.path === '') return true
  // ディレクトリはその下に何かあれば、ファイルは同じキーがあればある。どちらも path から始まるものの一覧で分かる。
  // path そのもののキーは、path から始まるキーの中で辞書順の最初なので、1 ページ目に入る。
  const page = await api.list({ connectionId, bucket: target.bucket, prefix: target.path, recursive: false })
  if (target.path.endsWith('/')) return page.directories.length > 0 || page.files.length > 0
  return page.files.some(file => file.key === target.path)
}
