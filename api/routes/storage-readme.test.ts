import { createTestAppWithPrincipal, testPrincipal } from '../lib/test-fixtures/request-principal.js'
import {
  DeleteObjectCommand,
  GetObjectCommand,
  NoSuchKey,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3'
import { mockClient } from 'aws-sdk-client-mock'
import { Readable } from 'node:stream'
import { Hono } from 'hono'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { createPools, closePools, type Pools } from '../db.js'
import { README_MAX_BYTES, mountStorageReadmeRoutes } from './storage-readme.js'
import type { ResponseCache } from '../lib/storage-cache.js'

const RW = process.env.MDC_TEST_DATABASE_URL
  ?? 'postgres://dashboard_rw:CHANGEME@localhost:5432/dashboard_test'
const RO = RW.replace('dashboard_rw', 'dashboard_ro')
const pools = createPools({ rw: RW, ro: RO })
const storageMock = mockClient(S3Client)
const storage = new S3Client({})
const getStorage = async (): Promise<S3Client> => storage

const TEST_CONN_ID = 'testconn01'

async function seedConnection(p: Pools, id: string): Promise<void> {
  await p.rw.query(
    `INSERT INTO storage_connections
       (id, name, endpoint, region, access_key_id_enc, secret_access_key_enc, access_key_id_masked, force_path_style)
     VALUES ($1, $1, 'https://test.example/', 'auto', 'v1:enc', 'v1:enc', 'AKIA…XYZ4', true)
     ON CONFLICT (id) DO NOTHING`,
    [id],
  )
}

// 差し替え可能な fake キャッシュ (storage-list.test.ts と同じ形)。
function passthroughCache(): ResponseCache {
  return {
    get: async () => null,
    set: async () => null,
    invalidateScope: async () => {},
    invalidateConnection: async () => {},
  }
}

let cache: ResponseCache = passthroughCache()

function readmeApp(tokenName = 'sato') {
  const app = createTestAppWithPrincipal(testPrincipal(tokenName))
  mountStorageReadmeRoutes(app, {
    getStorage,
    pools,
    cache: {
      get: s => cache.get(s),
      set: (s, p) => cache.set(s, p),
      invalidateScope: (c, b, p) => cache.invalidateScope(c, b, p),
      invalidateConnection: c => cache.invalidateConnection(c),
    },
  })
  return app
}
const app = readmeApp()

beforeEach(async () => {
  storageMock.reset()
  storageMock.on(GetObjectCommand).rejects(
    new NoSuchKey({ message: 'no', $metadata: {} })
  )
  cache = passthroughCache()
  // CASCADE で接続シードと一緒に storage_readme_meta もクリアされる。
  await pools.rw.query('TRUNCATE storage_connections CASCADE')
  await seedConnection(pools, TEST_CONN_ID)
})
afterAll(() => closePools(pools))

describe('GET /storage/:connectionId/readme', () => {
  it('README があれば本文と meta を返す', async () => {
    storageMock.on(GetObjectCommand, { Bucket: 'b', Key: 'voice/jp/README.md' })
      .resolves({
        Body: Readable.from(Buffer.from('# Voice JP\nhello')) as never,
      })
    await pools.rw.query(
      `INSERT INTO storage_readme_meta(connection_id, bucket, prefix, last_editor, size_bytes)
       VALUES($1,'b','voice/jp/','tanaka',16)`,
      [TEST_CONN_ID],
    )
    const res = await app.request(
      `/storage/${TEST_CONN_ID}/readme?bucket=b&prefix=voice/jp/`,
    )
    expect(res.status).toBe(200)
    const body = (await res.json()) as {
      exists: true; body: string; last_editor: string | null
    }
    expect(body.exists).toBe(true)
    expect(body.body).toBe('# Voice JP\nhello')
    expect(body.last_editor).toBe('tanaka')
  })

  it('README が無ければ exists:false を返す', async () => {
    storageMock.on(GetObjectCommand).rejects(
      new NoSuchKey({ message: 'no', $metadata: {} })
    )
    const res = await app.request(
      `/storage/${TEST_CONN_ID}/readme?bucket=b&prefix=missing/`,
    )
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ exists: false, has_history: false })
  })

  it('README を消したあとも、履歴があれば has_history を返す', async () => {
    await pools.rw.query(
      `INSERT INTO storage_readme_history (connection_id, bucket, prefix, body, size_bytes, editor)
       VALUES ($1, 'b', 'gone/', '', 0, 'tanaka')`,
      [TEST_CONN_ID],
    )
    const res = await app.request(`/storage/${TEST_CONN_ID}/readme?bucket=b&prefix=gone/`)
    expect(await res.json()).toEqual({ exists: false, has_history: true })
  })

  it('バケット直下 (空の prefix) でも扱える', async () => {
    storageMock.on(GetObjectCommand, { Bucket: 'b', Key: 'README.md' })
      .resolves({
        Body: Readable.from(Buffer.from('root')) as never,
      })
    const res = await app.request(`/storage/${TEST_CONN_ID}/readme?bucket=b&prefix=`)
    expect(res.status).toBe(200)
    const body = (await res.json()) as { exists: true; body: string }
    expect(body.body).toBe('root')
  })

  it('bucket が無ければ 400', async () => {
    const res = await app.request(`/storage/${TEST_CONN_ID}/readme`)
    expect(res.status).toBe(400)
  })

  it('画面から保存できる大きさを超える README は読まずに 413 を返す', async () => {
    const reads = countingBody(README_MAX_BYTES + 1)
    storageMock.on(GetObjectCommand, { Bucket: 'b', Key: 'big/README.md' })
      .resolves({ Body: reads.body as never, ContentLength: README_MAX_BYTES + 1 })
    const res = await app.request(`/storage/${TEST_CONN_ID}/readme?bucket=b&prefix=big/`)
    expect(res.status).toBe(413)
    expect(await res.json()).toMatchObject({ code: 'readme_too_large' })
    expect(reads.bytesRead()).toBe(0)
  })

  it('大きさを返さない置き場でも、上限を超えたところで読むのをやめる', async () => {
    const reads = countingBody(README_MAX_BYTES * 4)
    storageMock.on(GetObjectCommand, { Bucket: 'b', Key: 'big/README.md' })
      .resolves({ Body: reads.body as never })
    const res = await app.request(`/storage/${TEST_CONN_ID}/readme?bucket=b&prefix=big/`)
    expect(res.status).toBe(413)
    expect(reads.bytesRead()).toBeLessThan(README_MAX_BYTES * 2)
  })
})

// size バイトの本文を 64 KiB ずつ流し、読み手が実際に引き出した量を数える。
function countingBody(size: number): { body: Readable; bytesRead: () => number } {
  const chunkSize = 64 * 1024
  let sent = 0
  const body = new Readable({
    read() {
      if (sent >= size) { this.push(null); return }
      const length = Math.min(chunkSize, size - sent)
      sent += length
      this.push(Buffer.alloc(length, 0x61))
    },
  })
  return { body, bytesRead: () => sent }
}

describe('PUT /storage/:connectionId/readme', () => {
  it('本文を書き込み、meta を upsert する', async () => {
    storageMock.on(PutObjectCommand).resolves({})
    const res = await readmeApp('sato').request(`/storage/${TEST_CONN_ID}/readme`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        bucket: 'b', prefix: 'voice/jp/', body: 'new body',
      }),
    })
    expect(res.status).toBe(200)
    const body = (await res.json()) as { ok: true; size_bytes: number }
    expect(body.ok).toBe(true)
    expect(body.size_bytes).toBe(Buffer.byteLength('new body', 'utf-8'))

    // Storage PUT が正しいキーと content-type で呼ばれたか確認する
    const calls = storageMock.commandCalls(PutObjectCommand)
    expect(calls).toHaveLength(1)
    expect(calls[0].args[0].input).toMatchObject({
      Bucket: 'b',
      Key: 'voice/jp/README.md',
      ContentType: 'text/markdown',
    })

    // DB 行が挿入されたか確認する (connection_id 付き)。
    const r = await pools.rw.query(
      'SELECT connection_id, bucket, prefix, last_editor, size_bytes FROM storage_readme_meta'
    )
    expect(r.rows).toEqual([
      {
        connection_id: TEST_CONN_ID,
        bucket: 'b', prefix: 'voice/jp/', last_editor: 'sato', size_bytes: 8,
      },
    ])
  })

  it('既にある meta 行は上書きする', async () => {
    storageMock.on(PutObjectCommand).resolves({})
    await pools.rw.query(
      `INSERT INTO storage_readme_meta(connection_id, bucket, prefix, last_editor, size_bytes)
       VALUES($1,'b','voice/jp/','tanaka',5)`,
      [TEST_CONN_ID],
    )
    const res = await readmeApp('sato').request(`/storage/${TEST_CONN_ID}/readme`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        bucket: 'b', prefix: 'voice/jp/', body: 'newer',
      }),
    })
    expect(res.status).toBe(200)
    const r = await pools.rw.query(
      'SELECT last_editor, size_bytes FROM storage_readme_meta'
    )
    expect(r.rows).toEqual([{ last_editor: 'sato', size_bytes: 5 }])
  })

  it('storage への PUT が失敗したら DB には触らない', async () => {
    storageMock.on(PutObjectCommand).rejects(new Error('storage down'))
    const res = await readmeApp('sato').request(`/storage/${TEST_CONN_ID}/readme`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        bucket: 'b', prefix: 'voice/jp/', body: 'new',
      }),
    })
    expect(res.status).toBe(500)
    const r = await pools.rw.query('SELECT count(*) FROM storage_readme_meta')
    expect(r.rows[0].count).toBe('0')
  })

  it('鍵に書き込みの権限が無い (403) と、一覧と同じ storage_access_denied で理由を返す', async () => {
    storageMock.on(PutObjectCommand).rejects(Object.assign(new Error('Access Denied'), {
      name: 'AccessDenied', $metadata: { httpStatusCode: 403 },
    }))
    const res = await readmeApp('sato').request(`/storage/${TEST_CONN_ID}/readme`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bucket: 'b', prefix: 'voice/jp/', body: 'new' }),
    })
    expect(res.status).toBe(502)
    expect(await res.json()).toMatchObject({ code: 'storage_access_denied', error: expect.stringContaining('AccessDenied') })
  })

  it('バケットが無いと bucket_not_found を返す', async () => {
    storageMock.on(GetObjectCommand).rejects(Object.assign(new Error('The specified bucket does not exist'), {
      name: 'NoSuchBucket', $metadata: { httpStatusCode: 404 },
    }))
    const res = await readmeApp('sato').request(`/storage/${TEST_CONN_ID}/readme`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bucket: 'missing-bucket', prefix: '', body: 'new' }),
    })
    expect(res.status).toBe(404)
    expect(await res.json()).toMatchObject({ code: 'bucket_not_found' })
  })

  it('バケット名になりえない文字列 (URL など) には、S3 に送らず理由を書いた 400 を返す', async () => {
    const put = await readmeApp('sato').request(`/storage/${TEST_CONN_ID}/readme`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bucket: 'http://example.com', prefix: '', body: 'new' }),
    })
    expect(put.status).toBe(400)
    expect(await put.json()).toMatchObject({ code: 'invalid_request', error: expect.stringContaining('bucket: bucket names cannot contain') })
    const get = await readmeApp('sato').request(`/storage/${TEST_CONN_ID}/readme?bucket=${encodeURIComponent('http:')}`)
    expect(get.status).toBe(400)
    expect(await get.json()).toMatchObject({ code: 'invalid_request', error: expect.stringContaining('invalid bucket name "http:"') })
    expect(storageMock.calls()).toHaveLength(0)
  })

  it('壊れた JSON body は 400', async () => {
    const res = await app.request(`/storage/${TEST_CONN_ID}/readme`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bucket: 'b' }), // prefix・body・editorが無い
    })
    expect(res.status).toBe(400)
  })

  it('storage への PUT 後に DB 書き込みが失敗したら ok と meta_stale を返す', async () => {
    storageMock.on(PutObjectCommand).resolves({})
    // 制約違反でDB書き込みを失敗させる。最も信頼性の高い方法: プールをエラーを起こす
    // クエリで毒見させる。sentinel `editor` 値を用いて `pools.rw.query` を一度
    // ラップして事前失敗させる方法もあるが、このテストはブラックボックスのまま維持するため、
    // アドホックな CHECK 制約を一時的に追加してプレフィックスを拒否させる。
    await pools.rw.query(
      `ALTER TABLE storage_readme_meta ADD CONSTRAINT temp_no_z
         CHECK (last_editor <> 'POISON')`
    )
    try {
      const res = await readmeApp('POISON').request(`/storage/${TEST_CONN_ID}/readme`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bucket: 'b', prefix: 'a/', body: 'x',
        }),
      })
      expect(res.status).toBe(200)
      const body = (await res.json()) as {
        ok: true; meta_stale: true; size_bytes: number
      }
      expect(body.ok).toBe(true)
      expect(body.meta_stale).toBe(true)
      expect(body.size_bytes).toBe(1)
      // Storage PUT は実行されたはず
      expect(storageMock.commandCalls(PutObjectCommand)).toHaveLength(1)
      // DB 行は空のまま
      const r = await pools.rw.query('SELECT count(*) FROM storage_readme_meta')
      expect(r.rows[0].count).toBe('0')
    } finally {
      await pools.rw.query(
        `ALTER TABLE storage_readme_meta DROP CONSTRAINT IF EXISTS temp_no_z`
      )
    }
  })
})

describe('PUT /storage/:connectionId/readme — 空の本文', () => {
  const putBody = (body: string, editor = 'sato') => readmeApp(editor).request(`/storage/${TEST_CONN_ID}/readme`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ bucket: 'b', prefix: 'p/', body }),
  })

  it('README が無い場所に空の本文を保存しても、0 バイトの README を作らない', async () => {
    storageMock.on(PutObjectCommand).resolves({})
    const res = await putBody('')
    expect(await res.json()).toEqual({ ok: true, size_bytes: 0 })
    expect(storageMock.commandCalls(PutObjectCommand)).toHaveLength(0)
    expect(storageMock.commandCalls(DeleteObjectCommand)).toHaveLength(0)
    const r = await pools.rw.query('SELECT count(*)::text AS count FROM storage_readme_history')
    expect(r.rows[0].count).toBe('0')
  })

  it('ある README を空白だけの本文で保存すると、README を消して履歴に空の本文を残す', async () => {
    storageMock.on(GetObjectCommand, { Bucket: 'b', Key: 'p/README.md' }).resolves({
      Body: Readable.from(Buffer.from('# old')) as never,
    })
    storageMock.on(DeleteObjectCommand).resolves({})
    await pools.rw.query(
      `INSERT INTO storage_readme_meta(connection_id, bucket, prefix, last_editor, size_bytes)
       VALUES($1,'b','p/','tanaka',5)`,
      [TEST_CONN_ID],
    )

    const res = await putBody('  \n', 'sato')
    expect(await res.json()).toEqual({ ok: true, size_bytes: 0 })
    expect(storageMock.commandCalls(DeleteObjectCommand)).toHaveLength(1)
    expect(storageMock.commandCalls(DeleteObjectCommand)[0].args[0].input).toEqual({ Bucket: 'b', Key: 'p/README.md' })
    expect(storageMock.commandCalls(PutObjectCommand)).toHaveLength(0)

    const history = await pools.rw.query(`SELECT body, size_bytes, editor FROM storage_readme_history`)
    expect(history.rows).toEqual([{ body: '', size_bytes: 0, editor: 'sato' }])
    // 最終編集は今ある README のものなので、消したら残さない。
    const meta = await pools.rw.query('SELECT count(*)::text AS count FROM storage_readme_meta')
    expect(meta.rows[0].count).toBe('0')
  })
})

describe('PUT /storage/:connectionId/readme — 履歴記録', () => {
  it('PUT 成功時に storage_readme_history へ INSERT される (path 単位で append)', async () => {
    storageMock.on(PutObjectCommand).resolves({})
    // 同じ path で 2 回 PUT
    await readmeApp('tanaka').request(`/storage/${TEST_CONN_ID}/readme`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bucket: 'b', prefix: 'p/', body: 'v1' }),
    })
    await readmeApp('sato').request(`/storage/${TEST_CONN_ID}/readme`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bucket: 'b', prefix: 'p/', body: 'v2 updated' }),
    })
    const r = await pools.rw.query(
      `SELECT body, editor, size_bytes FROM storage_readme_history
         WHERE connection_id=$1 AND bucket='b' AND prefix='p/' ORDER BY edited_at`,
      [TEST_CONN_ID],
    )
    expect(r.rows.length).toBe(2)
    expect(r.rows[0]).toMatchObject({ body: 'v1', editor: 'tanaka', size_bytes: 2 })
    expect(r.rows[1]).toMatchObject({ body: 'v2 updated', editor: 'sato', size_bytes: 10 })
  })

  it('同じ本文の再保存ではS3 PUTと履歴追加をしない', async () => {
    storageMock.on(GetObjectCommand, { Bucket: 'b', Key: 'p/README.md' }).resolves({
      Body: Readable.from(Buffer.from('same')) as never,
    })
    storageMock.on(PutObjectCommand).resolves({})
    const res = await readmeApp('sato').request(`/storage/${TEST_CONN_ID}/readme`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bucket: 'b', prefix: 'p/', body: 'same' }),
    })
    expect(res.status).toBe(200)
    expect(storageMock.commandCalls(PutObjectCommand)).toHaveLength(0)
    const r = await pools.rw.query(
      `SELECT count(*)::text AS count FROM storage_readme_history WHERE connection_id = $1`,
      [TEST_CONN_ID],
    )
    expect(r.rows[0].count).toBe('0')
  })
})

describe('GET /storage/:connectionId/readme/history', () => {
  beforeEach(async () => {
    // 履歴を 3 件投入 (時系列で降順に取れることを確認)
    for (const [body, editor] of [['v1', 'a'], ['v2', 'b'], ['v3', 'a']] as const) {
      await pools.rw.query(
        `INSERT INTO storage_readme_history(connection_id, bucket, prefix, body, size_bytes, editor)
         VALUES($1, 'b', 'p/', $2, $3, $4)`,
        [TEST_CONN_ID, body, body.length, editor],
      )
    }
  })

  it('versions を edited_at DESC で返す', async () => {
    const res = await app.request(
      `/storage/${TEST_CONN_ID}/readme/history?bucket=b&prefix=p/`,
    )
    expect(res.status).toBe(200)
    const json = (await res.json()) as { versions: Array<{ editor: string; size_bytes: number; id: number }> }
    expect(json.versions.length).toBe(3)
    // 最新 = v3 (editor 'a')
    expect(json.versions[0].editor).toBe('a')
    expect(json.versions[0].size_bytes).toBe(2)
    // 2 番目 = v2
    expect(json.versions[1].editor).toBe('b')
  })

  it('limit でページサイズを制限できる', async () => {
    const res = await app.request(
      `/storage/${TEST_CONN_ID}/readme/history?bucket=b&prefix=p/&limit=2`,
    )
    const json = (await res.json()) as { versions: unknown[] }
    expect(json.versions.length).toBe(2)
  })

  it('該当無しは空配列', async () => {
    const res = await app.request(
      `/storage/${TEST_CONN_ID}/readme/history?bucket=b&prefix=other/`,
    )
    const json = (await res.json()) as { versions: unknown[] }
    expect(json.versions).toEqual([])
  })

  it('bucket 未指定で 400', async () => {
    const res = await app.request(`/storage/${TEST_CONN_ID}/readme/history`)
    expect(res.status).toBe(400)
  })
})

describe('GET /storage/:connectionId/readme/history/:id', () => {
  it('特定版の body と meta を返す', async () => {
    const ins = await pools.rw.query<{ id: string }>(
      `INSERT INTO storage_readme_history(connection_id, bucket, prefix, body, size_bytes, editor)
       VALUES($1, 'b', 'p/', '# v42', 5, 'tanaka')
       RETURNING id`,
      [TEST_CONN_ID],
    )
    const id = ins.rows[0].id
    const res = await app.request(`/storage/${TEST_CONN_ID}/readme/history/${id}`)
    expect(res.status).toBe(200)
    const json = (await res.json()) as { body: string; editor: string; bucket: string; prefix: string }
    expect(json).toMatchObject({ body: '# v42', editor: 'tanaka', bucket: 'b', prefix: 'p/' })
  })

  it('id 未存在で 404', async () => {
    const res = await app.request(`/storage/${TEST_CONN_ID}/readme/history/999999999`)
    expect(res.status).toBe(404)
  })

  it('id が数字でない場合 400', async () => {
    const res = await app.request(`/storage/${TEST_CONN_ID}/readme/history/abc`)
    expect(res.status).toBe(400)
  })
})

describe('GET /storage/:connectionId/readmes/search', () => {
  beforeEach(async () => {
    // 同じ path で 2 版 (古い版にだけ "古い" あり)、別 path に "find me"
    await pools.rw.query(
      `INSERT INTO storage_readme_history(connection_id, bucket, prefix, body, size_bytes, editor) VALUES
        ($1, 'b', 'p1/', '古い記述だけ',  18, 'a'),
        ($1, 'b', 'p1/', '新しい記述',     12, 'a'),
        ($1, 'b', 'p2/', 'find me here',  12, 'b')`,
      [TEST_CONN_ID],
    )
  })

  it('現在版 (DISTINCT ON 最新) のみを対象に LIKE 検索', async () => {
    // p1 の最新版には "古い" は無い → ヒット 0
    const r1 = await app.request(`/storage/${TEST_CONN_ID}/readmes/search?q=${encodeURIComponent('古い')}`)
    const j1 = (await r1.json()) as { hits: unknown[] }
    expect(j1.hits).toEqual([])
    // p2 で "find" にヒット
    const r2 = await app.request(`/storage/${TEST_CONN_ID}/readmes/search?q=find`)
    const j2 = (await r2.json()) as { hits: Array<{ bucket: string; prefix: string }> }
    expect(j2.hits.length).toBe(1)
    expect(j2.hits[0]).toMatchObject({ bucket: 'b', prefix: 'p2/' })
  })

  it('q が 1 文字以下で 400', async () => {
    const res = await app.request(`/storage/${TEST_CONN_ID}/readmes/search?q=x`)
    expect(res.status).toBe(400)
  })

  it('ヒットに一致した行の抜粋と、その中の一致した所を添える', async () => {
    await pools.rw.query(
      `INSERT INTO storage_readme_history(connection_id, bucket, prefix, body, size_bytes, editor)
       VALUES ($1, 'b', 'code/', $2, 60, 'c')`,
      [TEST_CONN_ID, '# 読み込み例\n\nimport soundfile as sf\nprint(sf.read)'],
    )
    const res = await app.request(`/storage/${TEST_CONN_ID}/readmes/search?q=SoundFile`)
    const body = (await res.json()) as { hits: Array<{ prefix: string; snippet: unknown }> }
    expect(body.hits).toEqual([expect.objectContaining({
      prefix: 'code/',
      snippet: { text: 'import soundfile as sf', match_start: 7, match_length: 9 },
    })])
  })

  it('% と _ は LIKE の記号ではなく文字として探す', async () => {
    await pools.rw.query(
      `INSERT INTO storage_readme_history(connection_id, bucket, prefix, body, size_bytes, editor)
       VALUES ($1, 'b', 'rate/', '正解率 95% の版', 20, 'c')`,
      [TEST_CONN_ID],
    )
    const percent = await app.request(`/storage/${TEST_CONN_ID}/readmes/search?q=${encodeURIComponent('5%')}`)
    expect(((await percent.json()) as { hits: Array<{ prefix: string }> }).hits.map(hit => hit.prefix)).toEqual(['rate/'])
    // 「_」が任意の 1 文字に一致すると、p1/・p2/ も含めて何にでも当たる。
    const underscore = await app.request(`/storage/${TEST_CONN_ID}/readmes/search?q=${encodeURIComponent('__')}`)
    expect(((await underscore.json()) as { hits: unknown[] }).hits).toEqual([])
  })
})

describe('接続が見つからないとき', () => {
  it('存在しない connectionId への GET は 404', async () => {
    // テストのローカルフェイク getStorage をバイパスするため、
    // ConnectionNotFoundError を投げるファクトリを持つ新しいアプリをマウントする。
    const { ConnectionNotFoundError } = await import('../storage.js')
    const localApp = new Hono()
    mountStorageReadmeRoutes(localApp, {
      getStorage: async (id: string) => { throw new ConnectionNotFoundError(id) },
      pools,
      cache: passthroughCache(),
    })
    const res = await localApp.request('/storage/missing0001/readme?bucket=b')
    expect(res.status).toBe(404)
    expect(await res.json()).toEqual({ error: 'connection not found', code: 'not_found' })
  })
})


describe('PUT /storage/:connectionId/readme — 一覧キャッシュの無効化', () => {
  it('README を書いたら同 prefix の一覧キャッシュを消す', async () => {
    await seedConnection(pools, TEST_CONN_ID)
    const invalidated: [string, string, string][] = []
    cache = {
      ...passthroughCache(),
      invalidateScope: async (c, b, p) => { invalidated.push([c, b, p]) },
    }

    storageMock.on(PutObjectCommand).resolves({})
    const res = await readmeApp('tester').request(`/storage/${TEST_CONN_ID}/readme`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bucket: 'b1', prefix: 'p/', body: '# hello' }),
    })
    expect(res.status).toBe(200)
    expect(invalidated).toEqual([[TEST_CONN_ID, 'b1', 'p/']])
  })
})
