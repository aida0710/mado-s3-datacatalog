import { ListBucketsCommand } from '@aws-sdk/client-s3'
import type { GetStorage } from '../routes/_storageRequest.js'

/**
 * 容量画面と定期schedulerで共有する、cacheを介さないbucket名一覧。
 * 容量の計測はこの一覧に無いbucketを対象から外すので、ページに分かれていても最後まで読む。
 */
export async function listStorageBucketNames(getStorage: GetStorage, connectionId: string): Promise<string[]> {
  const storage = await getStorage(connectionId)
  const names: string[] = []
  let continuationToken: string | undefined
  for (;;) {
    const page = await storage.send(new ListBucketsCommand({ ContinuationToken: continuationToken }))
    for (const bucket of page.Buckets ?? []) {
      if (bucket.Name) names.push(bucket.Name)
    }
    if (!page.ContinuationToken) break
    // 続きの指定を無視して同じ印を返すストレージで、読み続けて止まらなくならないようにする。
    if (page.ContinuationToken === continuationToken) {
      throw new Error('ListBuckets returned the same continuation token twice')
    }
    continuationToken = page.ContinuationToken
  }
  return names.sort((a, b) => a.localeCompare(b))
}
