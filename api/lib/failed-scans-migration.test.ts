import { readFile } from 'node:fs/promises'
import { afterAll, describe, expect, it } from 'vitest'
import { closePools, createPools } from '../db.js'

const database = process.env.MDC_TEST_DATABASE_URL
if (!database) throw new Error('MDC_TEST_DATABASE_URL is required')
const pools = createPools({ rw: database, ro: database })
afterAll(() => closePools(pools))

describe('migration 049', () => {
  it('1 件も数えずに失敗した走査の done を error に移し、ほかの走査の結果は残す', async () => {
    const client = await pools.rw.connect()
    try {
      await client.query('BEGIN')
      // 一時的な表を使い、移行をテスト用DBの適用済みの jobs から切り離す。
      await client.query(`
        CREATE TEMP TABLE jobs (
          id int PRIMARY KEY, kind text NOT NULL, status text NOT NULL, result jsonb, error text
        ) ON COMMIT DROP;
        INSERT INTO jobs VALUES
          (1, 'storage.scan', 'done', '{"objectCount":0,"totalBytes":0,"partial":true,"children":[],"extensions":[]}', NULL),
          (2, 'storage.scan', 'done', '{"objectCount":12,"totalBytes":34,"partial":true,"children":[],"extensions":[]}', NULL),
          (3, 'storage.scan', 'done', '{"objectCount":0,"totalBytes":0,"partial":false,"children":[],"extensions":[]}', NULL),
          (4, 'pricing.refresh', 'done', '{"objectCount":0,"partial":true}', NULL);
      `)
      const migration = await readFile(new URL('../migrations/049_failed_scans_as_errors.sql', import.meta.url), 'utf8')
      await client.query(migration)
      const rows = await client.query<{ id: number; status: string; result: unknown; error: string | null }>(
        'SELECT id, status, result, error FROM jobs ORDER BY id',
      )
      expect(rows.rows.map(row => [row.id, row.status, row.result === null, row.error])).toEqual([
        [1, 'error', true, 'the scan stopped before counting any object'],
        [2, 'done', false, null],
        [3, 'done', false, null],
        [4, 'done', false, null],
      ])
    } finally {
      await client.query('ROLLBACK')
      client.release()
    }
  })
})
