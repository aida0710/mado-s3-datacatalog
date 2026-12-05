import type { LatestJobs } from '../lib/api/types'

/** 走査の /jobs/latest の応答を組み立てる。書かなかったジョブは無い (null) とする。 */
export function latestScanJobs(jobs: Partial<LatestJobs>): LatestJobs {
  return { active: null, latestDone: null, latestFailure: null, ...jobs }
}
