import { describe, expect, it, vi } from 'vitest'
import { createCapacityScheduler } from './capacity-scheduler.js'
import { scanDedupKey } from '../routes/storage-scan.js'

describe('容量計測の scheduler', () => {
  it('期限を迎えたconnectionの全bucketをroot走査へ投入する', async () => {
    const attachJob = vi.fn()
    const markConnectionScheduled = vi.fn()
    const enqueueWithResult = vi.fn()
      .mockResolvedValueOnce({ id: 9, created: true })
      .mockResolvedValueOnce({ id: 10, created: true })
    const scheduler = createCapacityScheduler({
      capacity: {
        reserveDueConnections: vi.fn().mockResolvedValue(['c1']),
        syncBuckets: vi.fn(), attachJob, markConnectionScheduled,
        markConnectionPaused: vi.fn(), recordConnectionError: vi.fn(),
      },
      jobs: { enqueueWithResult },
      getConnectionConfig: vi.fn().mockResolvedValue({ scanEnabled: true, capacityMetricsEnabled: true }),
      listBuckets: vi.fn().mockResolvedValue(['archive', 'data']),
    })
    expect(await scheduler.runOnce()).toBe(1)
    expect(enqueueWithResult).toHaveBeenNthCalledWith(
      1, 'storage.scan', scanDedupKey('c1', 'archive', ''),
      { connectionId: 'c1', bucket: 'archive', prefix: '' },
    )
    expect(enqueueWithResult).toHaveBeenNthCalledWith(
      2, 'storage.scan', scanDedupKey('c1', 'data', ''),
      { connectionId: 'c1', bucket: 'data', prefix: '' },
    )
    expect(attachJob).toHaveBeenCalledTimes(2)
    expect(markConnectionScheduled).toHaveBeenCalledWith('c1')
  })

  it('bucketの一覧が取れないときは計測の対象を変えず、connectionの失敗として記録する', async () => {
    const syncBuckets = vi.fn()
    const recordConnectionError = vi.fn()
    const markConnectionScheduled = vi.fn()
    const listError = new Error('Service Unavailable')
    const scheduler = createCapacityScheduler({
      capacity: {
        reserveDueConnections: vi.fn().mockResolvedValue(['c1']),
        syncBuckets, attachJob: vi.fn(), markConnectionScheduled,
        markConnectionPaused: vi.fn(), recordConnectionError,
      },
      jobs: { enqueueWithResult: vi.fn() },
      getConnectionConfig: vi.fn().mockResolvedValue({ scanEnabled: true, capacityMetricsEnabled: true }),
      listBuckets: vi.fn().mockRejectedValue(listError),
    })
    await scheduler.runOnce()
    expect(syncBuckets).not.toHaveBeenCalled()
    expect(markConnectionScheduled).not.toHaveBeenCalled()
    expect(recordConnectionError).toHaveBeenCalledWith('c1', listError)
  })

  it('走査無効connectionはpausedにして投入しない', async () => {
    const markConnectionPaused = vi.fn()
    const enqueueWithResult = vi.fn()
    const scheduler = createCapacityScheduler({
      capacity: {
        reserveDueConnections: vi.fn().mockResolvedValue(['c1']),
        syncBuckets: vi.fn(), attachJob: vi.fn(), markConnectionScheduled: vi.fn(),
        markConnectionPaused, recordConnectionError: vi.fn(),
      },
      jobs: { enqueueWithResult },
      getConnectionConfig: vi.fn().mockResolvedValue({ scanEnabled: false, capacityMetricsEnabled: true }),
      listBuckets: vi.fn(),
    })
    await scheduler.runOnce()
    expect(markConnectionPaused).toHaveBeenCalledWith('c1')
    expect(enqueueWithResult).not.toHaveBeenCalled()
  })

  it('メトリクス集計無効connectionはpausedにして投入しない', async () => {
    const markConnectionPaused = vi.fn()
    const enqueueWithResult = vi.fn()
    const scheduler = createCapacityScheduler({
      capacity: {
        reserveDueConnections: vi.fn().mockResolvedValue(['c1']),
        syncBuckets: vi.fn(), attachJob: vi.fn(), markConnectionScheduled: vi.fn(),
        markConnectionPaused, recordConnectionError: vi.fn(),
      },
      jobs: { enqueueWithResult },
      getConnectionConfig: vi.fn().mockResolvedValue({ scanEnabled: true, capacityMetricsEnabled: false }),
      listBuckets: vi.fn(),
    })
    await scheduler.runOnce()
    expect(markConnectionPaused).toHaveBeenCalledWith('c1')
    expect(enqueueWithResult).not.toHaveBeenCalled()
  })
})
