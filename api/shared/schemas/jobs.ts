// ジョブ (走査・単価の更新) の応答: 進み具合と結果、投入の結果。
import { z } from 'zod'

// ── 走査ジョブ (spec: 2026-08-18-directory-scan-design.md) ──

/** 走査の結果に残す直下のサブディレクトリの件数 (サイズの大きい順)。画面は、これに満たなければ
 *  全部のサブディレクトリが入っている (残りは直下のファイルだけ) と読む。 */
export const SCAN_CHILDREN_LIMIT = 50

export const ScanResult = z.object({
  objectCount: z.number(),
  totalBytes: z.number(),
  children: z.array(z.object({
    name: z.string(), objectCount: z.number(), totalBytes: z.number(),
  })),
  extensions: z.array(z.object({
    ext: z.string(), objectCount: z.number(), totalBytes: z.number(),
  })),
  partial: z.boolean(),
})
export type ScanResult = z.infer<typeof ScanResult>

// 進捗。総数が分からない処理があるので count と ratio の 2 形式を持つ。
// 走査は count (S3 に件数 API が無く、初回は分母が出せない)。
export const JobProgress = z.union([
  z.object({ kind: z.literal('count'), done: z.number(), label: z.string().optional() }),
  z.object({
    kind: z.literal('ratio'), done: z.number(), total: z.number(), label: z.string().optional(),
  }),
])

export const Job = z.object({
  id: z.number(),
  status: z.enum(['queued', 'running', 'done', 'error', 'canceled']),
  progress: JobProgress.nullable().optional(),
  result: z.unknown(),
  error: z.string().nullable().optional(),
  finishedAt: z.string().nullable().optional(),
})
export type Job = z.infer<typeof Job>

/**
 * 開き直した画面が、走査などの状態を組み立て直すための 3 つのジョブ (/jobs/latest)。
 * 1 つにまとめると、再走査が失敗したときに前回の成功の結果が見えなくなり、同じ最後の成功を使う見積もりと食い違う。
 */
export const LatestJobs = z.object({
  /** 実行中 (queued・running) のジョブ。 */
  active: Job.nullable(),
  /** 最後に成功したジョブ。そのあとの再走査の間や、再走査が失敗したあとも、前回の結果として出す。 */
  latestDone: Job.nullable(),
  /** 最後に投入したジョブが失敗していれば、そのジョブ (latestDone より後に失敗している)。走査し直している間や、中止したあとは null。 */
  latestFailure: Job.nullable(),
})
export type LatestJobs = z.infer<typeof LatestJobs>

/** ジョブ投入の応答。走査も単価更新も同じ形。 */
export const StartJobOk = z.object({ jobId: z.number() })
export const StartScanOk = StartJobOk
