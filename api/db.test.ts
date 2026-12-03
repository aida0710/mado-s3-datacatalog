import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { createPools, closePools, withTransaction } from './db.js'

const RW = process.env.MDC_TEST_DATABASE_URL
  ?? 'postgres://dashboard_rw:CHANGEME@localhost:5432/dashboard_test'
const RO = RW.replace('dashboard_rw', 'dashboard_ro')

const pools = createPools({ rw: RW, ro: RO })

beforeEach(async () => {
  await pools.rw.query(`DELETE FROM app_settings WHERE key LIKE 'db-test%'`)
  await pools.rw.query('TRUNCATE storage_readme_meta')
})
afterAll(() => closePools(pools))

describe('createPools', () => {
  it('rw は INSERT でき、ro は SELECT できる', async () => {
    await pools.rw.query(
      `INSERT INTO app_settings(key, value) VALUES ($1, $2)`,
      ['db-test', 'hello']
    )
    const r = await pools.ro.query(
      `SELECT key, value FROM app_settings WHERE key LIKE 'db-test%'`
    )
    expect(r.rows).toEqual([{ key: 'db-test', value: 'hello' }])
  })

  it('ro は INSERT できない', async () => {
    await expect(
      pools.ro.query(
        `INSERT INTO app_settings(key, value) VALUES ('db-test-ro', 'y')`
      )
    ).rejects.toThrow(/permission denied/i)
  })

  it('ro は CREATE TABLE できない', async () => {
    await expect(
      pools.ro.query('CREATE TABLE t (id int)')
    ).rejects.toThrow(/permission denied/i)
  })
})

describe('withTransaction', () => {
  it('最後まで進めば commit する', async () => {
    await withTransaction(pools.rw, client =>
      client.query(`INSERT INTO app_settings(key, value) VALUES ('db-test-commit', 'a')`))
    const r = await pools.ro.query(`SELECT key FROM app_settings WHERE key = 'db-test-commit'`)
    expect(r.rows).toHaveLength(1)
  })

  it('途中で投げたら rollback し、元の例外を投げ直す', async () => {
    await expect(withTransaction(pools.rw, async client => {
      await client.query(`INSERT INTO app_settings(key, value) VALUES ('db-test-rollback', 'a')`)
      throw new Error('途中で失敗')
    })).rejects.toThrow('途中で失敗')
    const r = await pools.ro.query(`SELECT key FROM app_settings WHERE key = 'db-test-rollback'`)
    expect(r.rows).toHaveLength(0)
  })
})
