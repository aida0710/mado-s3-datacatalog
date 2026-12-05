import { GetObjectCommand, HeadObjectCommand, NoSuchKey, S3Client } from '@aws-sdk/client-s3'
import { mockClient } from 'aws-sdk-client-mock'
import { Readable } from 'node:stream'
import { Hono } from 'hono'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createReadStream, readFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'
import { mountStoragePreviewRoutes } from './storage-preview.js'
import { packTarEntries } from '../lib/test-fixtures/pack-tar.js'

const require = createRequire(import.meta.url)
const lzma = require('lzma-native') as { compress: (input: Buffer, preset: number) => Promise<Buffer> }
// 圧縮の速さを優先する (中身はほとんど 0 なので、強く圧縮しなくても小さい)。
const xzCompress = (input: Buffer): Promise<Buffer> => lzma.compress(input, 1)

const here = dirname(fileURLToPath(import.meta.url))
const fixture = (name: string) =>
  resolve(here, '../lib/test-fixtures', name)

const storageMock = mockClient(S3Client)
const storage = new S3Client({})
const getStorage = async (): Promise<S3Client> => storage
const TEST_CONN_ID = 'testconn01'
let app: Hono
let entryApp: Hono
const ENTRY_MAX = 1024

function createPreviewApp(maxBytes: number): Hono {
  const previewApp = new Hono()
  mountStoragePreviewRoutes(previewApp, {
    getStorage,
    env: {
      MDC_PREVIEW_TEXT_LIMIT: 8, MDC_PREVIEW_TAR_ENTRY_LIMIT: 200,
      MDC_PREVIEW_TARXZ_BYTE_LIMIT: 1_000_000, MDC_PREVIEW_TAR_ENTRY_MAX_BYTES: maxBytes,
    },
  })
  return previewApp
}

beforeEach(() => {
  storageMock.reset()
  app = createPreviewApp(100 * 1024 * 1024)
  entryApp = createPreviewApp(ENTRY_MAX)
})
afterEach(() => vi.restoreAllMocks())

describe('GET /storage/:connectionId/preview/text', () => {
  it('先頭 MDC_PREVIEW_TEXT_LIMIT バイトを text/plain で返す', async () => {
    storageMock.on(GetObjectCommand).resolves({
      Body: Readable.from(Buffer.from('hello world!! more content')) as never,
      ContentLength: 26,
    })
    const res = await app.request(`/storage/${TEST_CONN_ID}/preview/text?bucket=b&key=a.txt`)
    expect(res.status).toBe(200)
    const text = await res.text()
    expect(text.length).toBeLessThanOrEqual(8)
    expect(text).toBe('hello wo')
    expect(res.headers.get('content-type')).toMatch(/^text\/plain/)
  })

  it('bucket か key が無ければ 400', async () => {
    const res = await app.request(`/storage/${TEST_CONN_ID}/preview/text?key=a.txt`)
    expect(res.status).toBe(400)
  })

  it('上限より長いときは、打ち切ったことと全体のバイト数をヘッダーで知らせる', async () => {
    storageMock.on(GetObjectCommand).resolves({
      Body: Readable.from(Buffer.from('hello world!! more content')) as never,
      ContentLength: 26,
    })
    const res = await app.request(`/storage/${TEST_CONN_ID}/preview/text?bucket=b&key=a.txt`)
    expect(await res.text()).toBe('hello wo')
    expect(res.headers.get('x-preview-truncated')).toBe('1')
    expect(res.headers.get('x-preview-total-bytes')).toBe('26')
  })

  it('ちょうど上限の長さなら打ち切りのヘッダーは付けない', async () => {
    storageMock.on(GetObjectCommand).resolves({
      Body: Readable.from(Buffer.from('12345678')) as never,
      ContentLength: 8,
    })
    const res = await app.request(`/storage/${TEST_CONN_ID}/preview/text?bucket=b&key=a.txt`)
    expect(await res.text()).toBe('12345678')
    expect(res.headers.get('x-preview-truncated')).toBeNull()
    expect(res.headers.get('x-preview-total-bytes')).toBe('8')
  })

  it('ContentLength が無くても、上限を超えたことは読んだバイト数で分かる', async () => {
    storageMock.on(GetObjectCommand).resolves({
      Body: Readable.from(Buffer.from('hello world!! more content')) as never,
    })
    const res = await app.request(`/storage/${TEST_CONN_ID}/preview/text?bucket=b&key=a.txt`)
    expect(res.headers.get('x-preview-truncated')).toBe('1')
    expect(res.headers.get('x-preview-total-bytes')).toBeNull()
  })

  it('storage が NoSuchKey なら、無いオブジェクトの場所を文に入れて 404', async () => {
    storageMock.on(GetObjectCommand).rejects(
      new NoSuchKey({ message: 'no', $metadata: {} })
    )
    const res = await app.request(`/storage/${TEST_CONN_ID}/preview/text?bucket=example-bucket&key=samples/missing.txt`)
    expect(res.status).toBe(404)
    expect(await res.json()).toEqual({ error: 'object not found: s3://example-bucket/samples/missing.txt', code: 'not_found' })
  })

  it('バケット名になりえない文字列 (URL など) は S3 に送らず、理由を書いた 400 を返す', async () => {
    const res = await app.request(`/storage/${TEST_CONN_ID}/preview/text?bucket=${encodeURIComponent('http:')}&key=a.txt`)
    expect(res.status).toBe(400)
    expect(await res.json()).toMatchObject({ code: 'invalid_request', error: expect.stringContaining('invalid bucket name "http:"') })
    expect(storageMock.calls()).toHaveLength(0)
  })

  it('鍵が断られた (403) なら、一覧や README と同じ storage_access_denied で 502', async () => {
    storageMock.on(GetObjectCommand).rejects(
      Object.assign(new Error('Access Denied'), { name: 'AccessDenied', $metadata: { httpStatusCode: 403 } }),
    )
    const res = await app.request(`/storage/${TEST_CONN_ID}/preview/text?bucket=b&key=a.txt`)
    expect(res.status).toBe(502)
    expect(await res.json()).toMatchObject({ code: 'storage_access_denied', error: expect.stringContaining('AccessDenied') })
  })

  it('バケットが無ければ、オブジェクトが無いのと分けて bucket_not_found で 404', async () => {
    storageMock.on(GetObjectCommand).rejects(
      Object.assign(new Error('The specified bucket does not exist'), { name: 'NoSuchBucket', $metadata: { httpStatusCode: 404 } }),
    )
    const res = await app.request(`/storage/${TEST_CONN_ID}/preview/text?bucket=missing-bucket&key=a.txt`)
    expect(res.status).toBe(404)
    expect(await res.json()).toEqual({ error: 'bucket not found', code: 'bucket_not_found' })
  })

  it('ストレージが止まっていれば storage_unavailable で 502', async () => {
    storageMock.on(GetObjectCommand).rejects(
      Object.assign(new Error('Service Unavailable'), { name: 'ServiceUnavailable', $metadata: { httpStatusCode: 503 } }),
    )
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const res = await app.request(`/storage/${TEST_CONN_ID}/preview/text?bucket=b&key=a.txt`)
    expect(res.status).toBe(502)
    expect(await res.json()).toEqual({ error: 'storage service error', code: 'storage_unavailable' })
  })

  // 500 の internal_error だと、mado の不具合に見える。
  it('ストレージにつながらなければ、500 ではなく storage_unavailable で 502 にし、理由を書く', async () => {
    storageMock.on(GetObjectCommand).rejects(
      Object.assign(new Error('connect ECONNREFUSED 192.0.2.10:9000'), { code: 'ECONNREFUSED', $metadata: { attempts: 1, totalRetryDelay: 0 } }),
    )
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const res = await app.request(`/storage/${TEST_CONN_ID}/preview/text?bucket=b&key=a.txt`)
    expect(res.status).toBe(502)
    expect(await res.json()).toEqual({ error: 'could not connect to the endpoint (ECONNREFUSED)', code: 'storage_unavailable' })
  })
})

describe('GET /storage/:connectionId/preview/raw', () => {
  it('application/octet-stream と attachment の Content-Disposition で本文を流す', async () => {
    storageMock.on(GetObjectCommand).resolves({
      Body: Readable.from(Buffer.from('binary-bytes')) as never,
      ContentLength: 12,
    })
    const res = await app.request(
      `/storage/${TEST_CONN_ID}/preview/raw?bucket=b&key=path/to/file.bin`,
    )
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe('application/octet-stream')
    expect(res.headers.get('content-length')).toBe('12')
    const cd = res.headers.get('content-disposition') ?? ''
    expect(cd).toContain('attachment')
    expect(cd).toContain('filename="file.bin"')
    expect(cd).toContain("filename*=UTF-8''file.bin")
    expect(await res.text()).toBe('binary-bytes')
  })

  it('日本語ファイル名を RFC5987 で encode する', async () => {
    storageMock.on(GetObjectCommand).resolves({
      Body: Readable.from(Buffer.from('x')) as never,
      ContentLength: 1,
    })
    const res = await app.request(
      `/storage/${TEST_CONN_ID}/preview/raw?bucket=b&key=${encodeURIComponent('音声/サンプル.wav')}`,
    )
    expect(res.status).toBe(200)
    const cd = res.headers.get('content-disposition') ?? ''
    // ASCII fallback は非 ASCII を _ に
    expect(cd).toMatch(/filename="[_.\w]+"/)
    // UTF-8 真値で日本語 (% encode) を含む
    expect(cd).toContain(encodeURIComponent('サンプル.wav'))
  })

  it('bucket か key が無ければ 400', async () => {
    const res = await app.request(`/storage/${TEST_CONN_ID}/preview/raw?key=a`)
    expect(res.status).toBe(400)
  })

  it('storage が NoSuchKey なら 404', async () => {
    storageMock.on(GetObjectCommand).rejects(
      new NoSuchKey({ message: 'no', $metadata: {} }),
    )
    const res = await app.request(`/storage/${TEST_CONN_ID}/preview/raw?bucket=b&key=x`)
    expect(res.status).toBe(404)
  })
})

describe('GET /storage/:connectionId/preview/image', () => {
  it('キーの拡張子から推定した Content-Type で画像を中継する', async () => {
    storageMock.on(GetObjectCommand).resolves({
      Body: Readable.from(Buffer.from([0xff, 0xd8, 0xff])) as never,
    })
    const res = await app.request(
      `/storage/${TEST_CONN_ID}/preview/image?bucket=b&key=cat.jpg`,
    )
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe('image/jpeg')
    const buf = Buffer.from(await res.arrayBuffer())
    expect(buf).toEqual(Buffer.from([0xff, 0xd8, 0xff]))
  })

  it.each([
    ['cat.png',  'image/png'],
    ['cat.webp', 'image/webp'],
    ['cat.gif',  'image/gif'],
    ['cat.jpeg', 'image/jpeg'],
  ])('content-type for %s -> %s', async (key, expected) => {
    storageMock.on(GetObjectCommand).resolves({
      Body: Readable.from(Buffer.from([1, 2, 3])) as never,
    })
    const res = await app.request(
      `/storage/${TEST_CONN_ID}/preview/image?bucket=b&key=${key}`,
    )
    expect(res.headers.get('content-type')).toBe(expected)
  })

  it('bucket か key が無ければ 400', async () => {
    const res = await app.request(`/storage/${TEST_CONN_ID}/preview/image?bucket=b`)
    expect(res.status).toBe(400)
  })

  it('Content-Length が分かっていればそのまま付ける', async () => {
    storageMock.on(GetObjectCommand).resolves({
      Body: Readable.from(Buffer.from([1, 2, 3, 4, 5])) as never,
      ContentLength: 5,
    })
    const res = await app.request(
      `/storage/${TEST_CONN_ID}/preview/image?bucket=b&key=a.png`,
    )
    expect(res.headers.get('content-length')).toBe('5')
  })

  it('storage が NoSuchKey なら 404', async () => {
    storageMock.on(GetObjectCommand).rejects(
      new NoSuchKey({ message: 'no', $metadata: {} })
    )
    const res = await app.request(`/storage/${TEST_CONN_ID}/preview/image?bucket=b&key=missing.jpg`)
    expect(res.status).toBe(404)
    expect(await res.json()).toEqual({ error: 'object not found: s3://b/missing.jpg', code: 'not_found' })
  })
})

describe('GET /storage/:connectionId/preview/audio', () => {
  it('Range ヘッダを storage へ渡して 206 で返す', async () => {
    storageMock.on(GetObjectCommand, {
      Bucket: 'b', Key: 'a.mp3', Range: 'bytes=0-9',
    }).resolves({
      Body: Readable.from(Buffer.from('1234567890')) as never,
      ContentLength: 10,
      ContentRange: 'bytes 0-9/100',
    })
    const res = await app.request(`/storage/${TEST_CONN_ID}/preview/audio?bucket=b&key=a.mp3`, {
      headers: { Range: 'bytes=0-9' },
    })
    expect(res.status).toBe(206)
    expect(res.headers.get('content-range')).toBe('bytes 0-9/100')
    expect(res.headers.get('content-length')).toBe('10')
    expect(res.headers.get('content-type')).toBe('audio/mpeg')
    expect(res.headers.get('accept-ranges')).toBe('bytes')
  })

  it('Range が無ければ 200 で全体を返す', async () => {
    storageMock.on(GetObjectCommand).resolves({
      Body: Readable.from(Buffer.from('full')) as never,
      ContentLength: 4,
    })
    const res = await app.request(`/storage/${TEST_CONN_ID}/preview/audio?bucket=b&key=a.wav`)
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe('audio/wav')
    expect(res.headers.get('accept-ranges')).toBe('bytes')
    expect(res.headers.get('content-range')).toBeNull()
  })

  it.each([
    ['a.mp3',  'audio/mpeg'],
    ['a.wav',  'audio/wav'],
    ['a.flac', 'audio/flac'],
    ['a.ogg',  'audio/ogg'],
    ['a.oga',  'audio/ogg'],
    ['a.opus', 'audio/ogg'],
    ['a.m4a',  'audio/mp4'],
    ['a.m4b',  'audio/mp4'],
    ['a.aac',  'audio/aac'],
    ['a.weba', 'audio/webm'],
    ['a.aiff', 'audio/aiff'],
    ['a.aif',  'audio/aiff'],
    ['a.wma',  'audio/x-ms-wma'],
  ])('content-type for %s -> %s', async (key, expected) => {
    storageMock.on(GetObjectCommand).resolves({
      Body: Readable.from(Buffer.from([1])) as never,
    })
    const res = await app.request(
      `/storage/${TEST_CONN_ID}/preview/audio?bucket=b&key=${key}`,
    )
    expect(res.headers.get('content-type')).toBe(expected)
  })

  it('bucket か key が無ければ 400', async () => {
    const res = await app.request(`/storage/${TEST_CONN_ID}/preview/audio?bucket=b`)
    expect(res.status).toBe(400)
  })

  it('storage が NoSuchKey なら 404', async () => {
    storageMock.on(GetObjectCommand).rejects(
      new NoSuchKey({ message: 'no', $metadata: {} })
    )
    const res = await app.request(`/storage/${TEST_CONN_ID}/preview/audio?bucket=b&key=missing.mp3`)
    expect(res.status).toBe(404)
    expect(await res.json()).toEqual({ error: 'object not found: s3://b/missing.mp3', code: 'not_found' })
  })
})

describe('GET /storage/:connectionId/preview/video', () => {
  it('MP4のRange headerをstorageへ渡して206を返す', async () => {
    storageMock.on(GetObjectCommand, {
      Bucket: 'b', Key: 'clip.mp4', Range: 'bytes=100-199',
    }).resolves({
      Body: Readable.from(Buffer.alloc(100)) as never,
      ContentLength: 100,
      ContentRange: 'bytes 100-199/1000',
    })
    const res = await app.request(`/storage/${TEST_CONN_ID}/preview/video?bucket=b&key=clip.mp4`, {
      headers: { Range: 'bytes=100-199' },
    })
    expect(res.status).toBe(206)
    expect(res.headers.get('content-range')).toBe('bytes 100-199/1000')
    expect(res.headers.get('content-length')).toBe('100')
    expect(res.headers.get('content-type')).toBe('video/mp4')
    expect(res.headers.get('accept-ranges')).toBe('bytes')
  })

  it('RangeなしではMP4全体を200でstreamする', async () => {
    storageMock.on(GetObjectCommand).resolves({
      Body: Readable.from(Buffer.from('full')) as never,
      ContentLength: 4,
    })
    const res = await app.request(`/storage/${TEST_CONN_ID}/preview/video?bucket=b&key=clip.mp4`)
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe('video/mp4')
    expect(res.headers.get('accept-ranges')).toBe('bytes')
    expect(res.headers.get('content-range')).toBeNull()
  })

  it('bucketまたはkeyが無ければ400', async () => {
    const res = await app.request(`/storage/${TEST_CONN_ID}/preview/video?bucket=b`)
    expect(res.status).toBe(400)
  })

  it('storageにobjectが無ければ404', async () => {
    storageMock.on(GetObjectCommand).rejects(
      new NoSuchKey({ message: 'no', $metadata: {} }),
    )
    const res = await app.request(`/storage/${TEST_CONN_ID}/preview/video?bucket=b&key=missing.mp4`)
    expect(res.status).toBe(404)
  })
})

interface NdjsonEntryLine { entry: { name: string; size: number; type: string } }
interface NdjsonDoneLine {
  done: { truncated: boolean; hasMore: boolean; offset: number; limit: number }
}
interface NdjsonErrorLine { error: string; code: string }
interface NdjsonProgressLine { progress: { bytes: number; requests?: number; totalBytes?: number } }
type NdjsonLine = NdjsonEntryLine | NdjsonDoneLine | NdjsonErrorLine | NdjsonProgressLine

async function readNdjson(res: Response): Promise<NdjsonLine[]> {
  const text = await res.text()
  return text
    .split('\n')
    .filter(l => l.length > 0)
    .map(l => JSON.parse(l) as NdjsonLine)
}

function entriesOf(lines: NdjsonLine[]): { name: string; size: number; type: string }[] {
  return lines.flatMap(l => ('entry' in l ? [l.entry] : []))
}

function doneOf(lines: NdjsonLine[]): NdjsonDoneLine['done'] | undefined {
  return lines.find((l): l is NdjsonDoneLine => 'done' in l)?.done
}

describe('GET /storage/:connectionId/preview/tar', () => {
  it('tar.gz のエントリを NDJSON で流し、最後に done を出す', async () => {
    storageMock.on(GetObjectCommand).resolves({
      Body: createReadStream(fixture('sample.tar.gz')) as never,
    })
    const res = await app.request(
      `/storage/${TEST_CONN_ID}/preview/tar?bucket=b&key=foo/sample.tar.gz`,
    )
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toMatch(/x-ndjson/)
    const lines = await readNdjson(res)
    const done = doneOf(lines)
    expect(done?.truncated).toBe(false)
    expect(entriesOf(lines).map(e => e.name)).toEqual(
      expect.arrayContaining(['d/a.txt', 'd/b.txt', 'd/c.txt']),
    )
  })

  it('無圧縮の tar でもエントリを流せる', async () => {
    serveTar(readFileSync(fixture('sample.tar')))
    const res = await app.request(
      `/storage/${TEST_CONN_ID}/preview/tar?bucket=b&key=foo/sample.tar`,
    )
    expect(res.status).toBe(200)
    const names = entriesOf(await readNdjson(res)).map(e => e.name)
    expect(names).toEqual(expect.arrayContaining([
      'd/a.txt', 'd/b.txt', 'd/c.txt',
    ]))
  })

  it('tar.xz でもエントリを流せる', async () => {
    storageMock.on(GetObjectCommand).resolves({
      Body: createReadStream(fixture('sample.tar.xz')) as never,
    })
    const res = await app.request(
      `/storage/${TEST_CONN_ID}/preview/tar?bucket=b&key=foo/sample.tar.xz`,
    )
    expect(res.status).toBe(200)
    const names = entriesOf(await readNdjson(res)).map(e => e.name).sort()
    expect(names).toEqual(['d/', 'd/a.txt', 'd/b.txt', 'd/c.txt'])
  })

  it('?limit=2 で 2 件に絞り、done 行で hasMore:true を知らせる', async () => {
    storageMock.on(GetObjectCommand).resolves({
      Body: createReadStream(fixture('sample.tar.gz')) as never,
    })
    const res = await app.request(
      `/storage/${TEST_CONN_ID}/preview/tar?bucket=b&key=foo/sample.tar.gz&limit=2`,
    )
    expect(res.status).toBe(200)
    const lines = await readNdjson(res)
    expect(entriesOf(lines)).toHaveLength(2)
    const done = doneOf(lines)
    expect(done?.hasMore).toBe(true)
    expect(done?.truncated).toBe(false)
    expect(done?.offset).toBe(0)
    expect(done?.limit).toBe(2)
  })

  it('?offset で次のページを返す', async () => {
    storageMock.on(GetObjectCommand).resolves({
      Body: createReadStream(fixture('sample.tar.gz')) as never,
    })
    const r1 = await app.request(
      `/storage/${TEST_CONN_ID}/preview/tar?bucket=b&key=s.tar.gz&limit=2&offset=0`,
    )
    const lines1 = await readNdjson(r1)
    const e1 = entriesOf(lines1)
    expect(e1).toHaveLength(2)
    expect(doneOf(lines1)?.hasMore).toBe(true)

    storageMock.reset()
    storageMock.on(GetObjectCommand).resolves({
      Body: createReadStream(fixture('sample.tar.gz')) as never,
    })
    const r2 = await app.request(
      `/storage/${TEST_CONN_ID}/preview/tar?bucket=b&key=s.tar.gz&limit=2&offset=2`,
    )
    const lines2 = await readNdjson(r2)
    const e2 = entriesOf(lines2)
    expect(e2).toHaveLength(2)
    expect(doneOf(lines2)?.hasMore).toBe(false)
    expect(doneOf(lines2)?.offset).toBe(2)

    expect([...e1, ...e2].map(e => e.name).sort())
      .toEqual(['d/', 'd/a.txt', 'd/b.txt', 'd/c.txt'])
  })

  it('対応していない拡張子 (.zip) は 400', async () => {
    const res = await app.request(
      `/storage/${TEST_CONN_ID}/preview/tar?bucket=b&key=foo.zip`,
    )
    expect(res.status).toBe(400)
  })

  it('.tgz を gz として扱う', async () => {
    storageMock.on(GetObjectCommand).resolves({
      Body: createReadStream(fixture('sample.tar.gz')) as never,
    })
    const res = await app.request(
      `/storage/${TEST_CONN_ID}/preview/tar?bucket=b&key=foo/sample.tgz`,
    )
    expect(res.status).toBe(200)
  })

  it('bucket か key が無ければ 400', async () => {
    const res = await app.request(`/storage/${TEST_CONN_ID}/preview/tar?bucket=b`)
    expect(res.status).toBe(400)
  })

  it('storage が NoSuchKey なら status 200 のまま {error} 行を出す', async () => {
    storageMock.on(GetObjectCommand).rejects(
      new NoSuchKey({ message: 'no', $metadata: {} })
    )
    const res = await app.request(
      `/storage/${TEST_CONN_ID}/preview/tar?bucket=b&key=foo.tar.gz`,
    )
    // キーが見つからないと判明した時点でストリームはすでに 200 レスポンスを開いているため、
    // エラーは HTTP ステータスではなく NDJSON の `{error: ...}` 行として
    // 表面化する。フロントエンドはストリーム消費中のスロー済みエラーとして扱う。
    expect(res.status).toBe(200)
    const lines = await readNdjson(res)
    const errLine = lines.find((l): l is NdjsonErrorLine => 'error' in l)
    expect(errLine).toEqual({ error: 'object not found: s3://b/foo.tar.gz', code: 'not_found' })
  })

  it('鍵が断られたら、一覧と同じ storage_access_denied の {error} 行を出す', async () => {
    storageMock.on(GetObjectCommand).rejects(
      Object.assign(new Error('Access Denied'), { name: 'AccessDenied', $metadata: { httpStatusCode: 403 } }),
    )
    const res = await app.request(`/storage/${TEST_CONN_ID}/preview/tar?bucket=b&key=foo.tar.gz`)
    const errLine = (await readNdjson(res)).find((l): l is NdjsonErrorLine => 'error' in l)
    expect(errLine).toMatchObject({ code: 'storage_access_denied', error: expect.stringContaining('AccessDenied') })
  })

  it('無圧縮の tar が無いときも、無いオブジェクトの場所を {error} 行で出す', async () => {
    storageMock.on(HeadObjectCommand).rejects(
      Object.assign(new Error('NotFound'), { name: 'NotFound', $metadata: { httpStatusCode: 404 } }),
    )
    const res = await app.request(
      `/storage/${TEST_CONN_ID}/preview/tar?bucket=example-bucket&key=samples/missing.tar`,
    )
    const errLine = (await readNdjson(res)).find((l): l is NdjsonErrorLine => 'error' in l)
    expect(errLine).toEqual({ error: 'object not found: s3://example-bucket/samples/missing.tar', code: 'not_found' })
  })

  it('圧縮の tar では、進み具合の行にオブジェクト全体のバイト数を添える', async () => {
    const archive = readFileSync(fixture('sample.tar.gz'))
    storageMock.on(GetObjectCommand).resolves({
      Body: Readable.from(archive) as never,
      ContentLength: archive.length,
    })
    const res = await app.request(
      `/storage/${TEST_CONN_ID}/preview/tar?bucket=b&key=foo/sample.tar.gz`,
    )
    const progress = (await readNdjson(res)).flatMap(l => ('progress' in l ? [l.progress] : []))
    expect(progress[0]).toEqual({ bytes: 0, totalBytes: archive.length })
    expect(progress.at(-1)).toEqual({ bytes: archive.length, totalBytes: archive.length })
  })

  it('クライアントが reader.cancel() した後も S3 ストリームにデータが流れてプロセスが落ちない (stream mode)', async () => {
    // 本物の IncomingMessage の代わりに、手動で 'data' を流せる Readable を使う。
    // stream モード (tar.gz/.tar.xz) はオブジェクト全体を順次読みながら
    // 'data' イベントごとに write({progress}) を呼ぶため、クライアント切断後に
    // イベントが発火すると本番と同じ経路で再現できる。
    const stub = new Readable({ read() {} })
    storageMock.on(GetObjectCommand).resolves({ Body: stub as never })

    const uncaught: Error[] = []
    const onUncaught = (e: Error): void => { uncaught.push(e) }
    process.on('uncaughtException', onUncaught)
    try {
      const res = await app.request(
        `/storage/${TEST_CONN_ID}/preview/tar?bucket=b&key=foo/big.tar.gz`,
      )
      expect(res.status).toBe(200)
      const reader = res.body!.getReader()

      // 最初の行 ({"mode":"stream"}) を読んだところでクライアントが切断したと仮定する。
      const first = await reader.read()
      expect(first.done).toBe(false)

      await reader.cancel()

      // クライアント切断後も S3 からのダウンロードが (直そうとする前は) 続いていた
      // ケースを再現: PROGRESS_STEP (4MB) を超えるデータを流し込む。
      stub.push(Buffer.alloc(5 * 1024 * 1024, 1))
      stub.push(null)

      // 'data' ハンドラの (非同期の) 発火と、修正前なら投げられるはずの
      // 未捕捉例外に猶予を与える。
      await new Promise(r => setTimeout(r, 50))

      expect(uncaught).toEqual([])
      // stream モードのダウンロード自体が停止していること。
      expect(stub.destroyed).toBe(true)
    } finally {
      process.off('uncaughtException', onUncaught)
    }
  })
})

// ── /preview/tar-entry ─────────────────────────────────────────────
// head モード (?maxBytes=N) を含む。テスト用の app は
// MDC_PREVIEW_TAR_ENTRY_MAX_BYTES を小さくして 413 を到達可能にする。

function packOneEntryTar(name: string, bodySize: number): Promise<Buffer> {
  return packTarEntries([{ name, size: bodySize, fill: 0x41 }]) // 'A'
}

let fixtureVersion = 0
function serveTar(tar: Buffer): void {
  const etag = `"fixture-${++fixtureVersion}"`
  storageMock.on(HeadObjectCommand).resolves({ ContentLength: tar.length, ETag: etag })
  storageMock.on(GetObjectCommand).callsFake(input => {
    if (input.IfMatch != null && input.IfMatch !== etag) throw Object.assign(new Error('object changed'), { $metadata: { httpStatusCode: 412 } })
    const range = input.Range as string | undefined
    const match = range && /^bytes=(\d+)-(\d+)$/.exec(range)
    const start = match ? Number(match[1]) : 0
    const end = match ? Math.min(Number(match[2]), tar.length - 1) : tar.length - 1
    return {
      Body: Readable.from(tar.subarray(start, end + 1)),
      ContentLength: end - start + 1,
      ContentRange: match ? `bytes ${start}-${end}/${tar.length}` : undefined,
    }
  })
}

const entryUrl = (entry: string, qs = '') =>
  `/storage/${TEST_CONN_ID}/preview/tar-entry?bucket=b&key=a.tar&entry=${encodeURIComponent(entry)}${qs}`

describe('GET /storage/:connectionId/preview/tar-entry', () => {
  it('bucket / key / entry が欠けたら 400', async () => {
    const res = await entryApp.request(`/storage/${TEST_CONN_ID}/preview/tar-entry?bucket=b&key=a.tar`)
    expect(res.status).toBe(400)
  })

  it('アーカイブでない拡張子は 400', async () => {
    const res = await entryApp.request(`/storage/${TEST_CONN_ID}/preview/tar-entry?bucket=b&key=a.txt&entry=x`)
    expect(res.status).toBe(400)
  })

  it('存在しないエントリは 404 で、どのアーカイブの中を探したかを文に入れる', async () => {
    serveTar(await packOneEntryTar('present.txt', 10))
    const res = await entryApp.request(entryUrl('missing.txt'))
    expect(res.status).toBe(404)
    expect(await res.json()).toEqual({ error: 'entry not found: missing.txt in s3://b/a.tar', code: 'not_found', entry: 'missing.txt' })
  })

  it('アーカイブそのものが無ければ、無いオブジェクトの場所を 404 の文に入れる', async () => {
    storageMock.on(HeadObjectCommand).rejects(
      Object.assign(new Error('NotFound'), { name: 'NotFound', $metadata: { httpStatusCode: 404 } }),
    )
    const res = await entryApp.request(entryUrl('present.txt'))
    expect(res.status).toBe(404)
    expect(await res.json()).toEqual({ error: 'object not found: s3://b/a.tar', code: 'not_found' })
  })

  it('上限内なら 200 で本体を返し、拡張子から Content-Type を決める', async () => {
    serveTar(await packOneEntryTar('notes.txt', 100))
    const res = await entryApp.request(entryUrl('notes.txt'))
    expect(res.status).toBe(200)
    expect(res.headers.get('Content-Type')).toBe('text/plain; charset=utf-8')
    expect(res.headers.get('X-Preview-Truncated')).toBeNull()
    expect((await res.arrayBuffer()).byteLength).toBe(100)
  })

  it('MP4エントリをvideo/mp4で返す', async () => {
    serveTar(await packOneEntryTar('clip.mp4', 100))
    const res = await entryApp.request(entryUrl('clip.mp4'))
    expect(res.status).toBe(200)
    expect(res.headers.get('Content-Type')).toBe('video/mp4')
  })

  it('空ファイルは本文のS3取得をせず200を返す', async () => {
    serveTar(await packOneEntryTar('empty.txt', 0))
    const res = await entryApp.request(entryUrl('empty.txt'))
    expect(res.status).toBe(200)
    expect(res.headers.get('Content-Length')).toBe('0')
    expect(await res.text()).toBe('')
    expect(storageMock.commandCalls(GetObjectCommand)).toHaveLength(1)
  })

  it('圧縮tarはmaxBytes無しで上限を超えると413', async () => {
    serveTar(gzipSync(await packOneEntryTar('huge.bin', ENTRY_MAX + 1)))
    const res = await entryApp.request(entryUrl('huge.bin').replace('key=a.tar', 'key=a.tar.gz'))
    expect(res.status).toBe(413)
    expect(await res.json()).toMatchObject({ code: 'preview_limit_exceeded', limitBytes: expect.any(Number) })
  })

  it('圧縮tarで、探すエントリより前を一覧と同じ上限を超えて解凍したら413', async () => {
    // テストの app の MDC_PREVIEW_TARXZ_BYTE_LIMIT (1,000,000) を超える前置きのあとにエントリを置く。
    const tar = await packTarEntries([
      { name: 'filler.bin', size: 2_000_000, fill: 0 },
      { name: 'after.txt', size: 10, fill: 0x41 },
    ])
    serveTar(await xzCompress(tar))
    const res = await entryApp.request(entryUrl('after.txt').replace('key=a.tar', 'key=a.tar.xz'))
    expect(res.status).toBe(413)
    expect(await res.json()).toMatchObject({ code: 'preview_limit_exceeded', limitBytes: 1_000_000 })
  })

  it('maxBytes を付けると先頭だけを 200 で返し、切り詰めをヘッダで知らせる', async () => {
    // 本文が上限を超えていても 413 にならない = スニッフ経路が壊れない。
    serveTar(await packOneEntryTar('huge.bin', ENTRY_MAX + 1))
    const res = await entryApp.request(entryUrl('huge.bin', '&maxBytes=64'))
    expect(res.status).toBe(200)
    expect(res.headers.get('X-Preview-Truncated')).toBe('1')
    expect(res.headers.get('X-Preview-Total-Bytes')).toBe(String(ENTRY_MAX + 1))
    expect((await res.arrayBuffer()).byteLength).toBe(64)
  })

  it('圧縮 tar の先頭だけを返すときも、エントリ全体の大きさをヘッダで知らせる', async () => {
    serveTar(gzipSync(await packOneEntryTar('huge.bin', ENTRY_MAX + 1)))
    const res = await entryApp.request(entryUrl('huge.bin', '&maxBytes=64').replace('key=a.tar', 'key=a.tar.gz'))
    expect(res.status).toBe(200)
    expect(res.headers.get('X-Preview-Truncated')).toBe('1')
    expect(res.headers.get('X-Preview-Total-Bytes')).toBe(String(ENTRY_MAX + 1))
    expect((await res.arrayBuffer()).byteLength).toBe(64)
  })

  it('maxBytes が本体より大きければ全部返し、切り詰めヘッダは付かない', async () => {
    serveTar(await packOneEntryTar('small.bin', 32))
    const res = await entryApp.request(entryUrl('small.bin', '&maxBytes=1000'))
    expect(res.status).toBe(200)
    expect(res.headers.get('X-Preview-Truncated')).toBeNull()
    expect(res.headers.get('X-Preview-Total-Bytes')).toBe('32')
    expect((await res.arrayBuffer()).byteLength).toBe(32)
  })

  it('maxBytes はサーバー側の上限を超えられない', async () => {
    // maxBytes=999999 でも byteLimit は ENTRY_MAX に丸められる。
    serveTar(await packOneEntryTar('huge.bin', ENTRY_MAX + 500))
    const res = await entryApp.request(entryUrl('huge.bin', '&maxBytes=999999'))
    expect(res.status).toBe(200)
    expect((await res.arrayBuffer()).byteLength).toBe(ENTRY_MAX)
  })

  it('不正な maxBytes (0 / 負 / 非数値) は head モードにならない', async () => {
    for (const bad of ['0', '-1', 'abc']) {
      serveTar(gzipSync(await packOneEntryTar('huge.bin', ENTRY_MAX + 1)))
      const res = await entryApp.request(entryUrl('huge.bin', `&maxBytes=${bad}`).replace('key=a.tar', 'key=a.tar.gz'))
      expect(res.status, `maxBytes=${bad}`).toBe(413)
    }
  })
})
