import { ListBucketsCommand, S3Client } from '@aws-sdk/client-s3'
import { mockClient } from 'aws-sdk-client-mock'
import { beforeEach, describe, expect, it } from 'vitest'
import { listStorageBucketNames } from './storage-buckets.js'

const storageMock = mockClient(S3Client)
const storage = new S3Client({})
const getStorage = async (): Promise<S3Client> => storage

beforeEach(() => storageMock.reset())

describe('listStorageBucketNames', () => {
  it('続きの印があれば最後のページまで読み、名前順に返す', async () => {
    storageMock.on(ListBucketsCommand)
      .resolvesOnce({ Buckets: [{ Name: 'data' }, { Name: 'archive' }], ContinuationToken: 'next-1' })
      .resolvesOnce({ Buckets: [{ Name: 'corpus-a' }, {}] })

    expect(await listStorageBucketNames(getStorage, 'c1')).toEqual(['archive', 'corpus-a', 'data'])
    expect(storageMock.calls()).toHaveLength(2)
    expect(storageMock.calls()[1].args[0].input).toEqual({ ContinuationToken: 'next-1' })
  })

  it('同じ続きの印を返し続けるストレージでは、途中までの一覧を返さずに失敗する', async () => {
    storageMock.on(ListBucketsCommand).resolves({ Buckets: [{ Name: 'data' }], ContinuationToken: 'same' })

    await expect(listStorageBucketNames(getStorage, 'c1')).rejects.toThrow('same continuation token')
  })
})
