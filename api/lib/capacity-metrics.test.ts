import { describe, expect, it, vi } from 'vitest'
import { capacityMetricFamilies, createCapacityMetricsCollector } from './capacity-metrics.js'
import type { ConnectionCapacityTracking, LatestBucketCapacity, LatestPrefixCapacity } from './capacity-store.js'
import type { MetricFamily } from './metrics-collector.js'

const measured: LatestBucketCapacity = {
  connectionId: 'connection-a', bucket: 'example-bucket', consecutiveFailures: 2,
  totalBytes: '9007199254740993', objectCount: '500000',
  collectedAt: new Date('2026-09-23T00:00:00Z'),
}
const unmeasured: LatestBucketCapacity = {
  connectionId: 'connection-a', bucket: 'new', consecutiveFailures: 1,
  totalBytes: null, objectCount: null, collectedAt: null,
}
const measuredPrefix: LatestPrefixCapacity = {
  connectionId: 'connection-a', bucket: 'example-bucket', prefix: 'ja/',
  totalBytes: '9007199254740993', objectCount: '312440',
}
const tracked: ConnectionCapacityTracking = {
  connectionId: 'connection-a', connectionName: 'onprem s3', trackingEnabled: true, intervalSeconds: 21600,
  consecutiveFailures: 4,
}
const neverConfigured: ConnectionCapacityTracking = {
  connectionId: 'connection-b', connectionName: 'aws', trackingEnabled: false, intervalSeconds: null,
  consecutiveFailures: null,
}

function family(families: MetricFamily[], name: string): MetricFamily {
  const found = families.find(candidate => candidate.name === name)
  if (!found) throw new Error(`${name} is missing`)
  return found
}

describe('capacityMetricFamilies', () => {
  const families = capacityMetricFamilies({
    buckets: [measured, unmeasured],
    prefixes: [measuredPrefix],
    connections: [tracked, neverConfigured],
    now: new Date('2026-09-23T00:01:00Z'),
  })

  it('計測済みbucketの容量とobject数をBIGINTの文字列のまま出す', () => {
    const labels = { connection_id: 'connection-a', bucket: 'example-bucket' }
    expect(family(families, 'mado_storage_bucket_bytes').samples)
      .toEqual([{ labels, value: '9007199254740993' }])
    expect(family(families, 'mado_storage_bucket_objects').samples)
      .toEqual([{ labels, value: '500000' }])
    expect(family(families, 'mado_storage_capacity_collection_age_seconds').samples)
      .toEqual([{ labels, value: 60 }])
  })

  it('直下のディレクトリ別の容量とobject数をprefixのlabel付きで出す', () => {
    const labels = { connection_id: 'connection-a', bucket: 'example-bucket', prefix: 'ja/' }
    expect(family(families, 'mado_storage_prefix_bytes').samples)
      .toEqual([{ labels, value: '9007199254740993' }])
    expect(family(families, 'mado_storage_prefix_objects').samples)
      .toEqual([{ labels, value: '312440' }])
  })

  it('未計測bucketは失敗回数だけを出す', () => {
    expect(family(families, 'mado_storage_capacity_collection_failures').samples).toEqual([
      { labels: { connection_id: 'connection-a', bucket: 'example-bucket' }, value: 2 },
      { labels: { connection_id: 'connection-a', bucket: 'new' }, value: 1 },
    ])
  })

  it('connectionごとに名前と定期計測の有効・周期を出し、未設定の周期は出さない', () => {
    expect(family(families, 'mado_storage_connection_info').samples).toEqual([
      { labels: { connection_id: 'connection-a', connection_name: 'onprem s3' }, value: 1 },
      { labels: { connection_id: 'connection-b', connection_name: 'aws' }, value: 1 },
    ])
    expect(family(families, 'mado_storage_capacity_tracking_enabled').samples).toEqual([
      { labels: { connection_id: 'connection-a' }, value: 1 },
      { labels: { connection_id: 'connection-b' }, value: 0 },
    ])
    expect(family(families, 'mado_storage_capacity_tracking_interval_seconds').samples).toEqual([
      { labels: { connection_id: 'connection-a' }, value: 21600 },
    ])
  })

  it('bucketの一覧が取れない失敗はconnectionごとに数え、未設定のconnectionには出さない', () => {
    expect(family(families, 'mado_storage_capacity_connection_failures').samples).toEqual([
      { labels: { connection_id: 'connection-a' }, value: 4 },
    ])
  })

  it('snapshotの時刻が現在より後でも経過秒を負にしない', () => {
    const future = capacityMetricFamilies({
      buckets: [measured], prefixes: [], connections: [], now: new Date('2026-09-22T23:59:00Z'),
    })
    expect(family(future, 'mado_storage_capacity_collection_age_seconds').samples[0].value).toBe(0)
  })
})

describe('createCapacityMetricsCollector', () => {
  it('接続名・バケット・prefix・設定をすべて許可接続だけに絞る', async () => {
    const collector = createCapacityMetricsCollector({
      listLatestBucketCapacity: async () => [measured, { ...measured, connectionId: 'connection-b', bucket: 'private-bucket' }],
      listLatestPrefixCapacity: async () => [measuredPrefix, { ...measuredPrefix, connectionId: 'connection-b', prefix: 'private-prefix/' }],
      listConnectionTracking: async () => [tracked, neverConfigured],
    })
    const families = await collector.collect({ connectionIds: new Set(['connection-a']) })
    expect(families.flatMap(family => family.samples).every(sample => sample.labels.connection_id === 'connection-a')).toBe(true)
    expect(JSON.stringify(families)).not.toContain('private-')
    expect(JSON.stringify(families)).not.toContain('connection-b')
    expect((await collector.collect({ connectionIds: new Set() })).every(family => family.samples.length === 0)).toBe(true)
    expect(JSON.stringify(await collector.collect())).toContain('private-bucket')
  })
  it('storeから最新値とconnection設定を読んでfamilyを組み立てる', async () => {
    const store = {
      listLatestBucketCapacity: vi.fn().mockResolvedValue([measured]),
      listLatestPrefixCapacity: vi.fn().mockResolvedValue([measuredPrefix]),
      listConnectionTracking: vi.fn().mockResolvedValue([tracked]),
    }
    const collector = createCapacityMetricsCollector(store)
    expect(collector.name).toBe('capacity')
    const families = await collector.collect()
    expect(family(families, 'mado_storage_bucket_bytes').samples).toHaveLength(1)
    expect(family(families, 'mado_storage_prefix_bytes').samples).toHaveLength(1)
    expect(store.listLatestBucketCapacity).toHaveBeenCalledOnce()
    expect(store.listLatestPrefixCapacity).toHaveBeenCalledOnce()
    expect(store.listConnectionTracking).toHaveBeenCalledOnce()
  })
})
