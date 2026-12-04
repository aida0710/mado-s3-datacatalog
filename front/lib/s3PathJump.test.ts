import { describe, expect, it } from 'vitest'
import { findOpenTarget, readS3PathInput, type S3PathListing } from './s3PathJump'

const origin = 'https://mado.example.com'

describe('readS3PathInput', () => {
  it('空白だけの入力は empty', () => {
    expect(readS3PathInput('  ', origin)).toEqual({ kind: 'empty' })
  })

  it('この画面の Web URL は webUrl', () => {
    expect(readS3PathInput(`${origin}/storage/c1/example-bucket/foo/`, origin))
      .toEqual({ kind: 'webUrl', path: '/storage/c1/example-bucket/foo/' })
  })

  it('s3://bucket/key は s3', () => {
    expect(readS3PathInput('s3://example-bucket/foo', origin)).toEqual({ kind: 's3', bucket: 'example-bucket', prefix: 'foo' })
  })

  it('ほかのサイトの URL は unreadable', () => {
    expect(readS3PathInput('https://other.example.com/storage/c1/example-bucket/', origin)).toEqual({ kind: 'unreadable' })
  })
})

const listing = (prefix: string, data: Partial<S3PathListing['data']>): S3PathListing => ({
  bucket: 'example-bucket',
  prefix,
  data: { directories: [], files: [], nextCursor: null, ...data },
})

describe('findOpenTarget', () => {
  it('Web URL はそのパスへ移り、表示は %xx を戻す', () => {
    expect(findOpenTarget({
      connectionId: 'c1',
      input: { kind: 'webUrl', path: '/storage/c1/example-bucket/a%20b/' },
      listing: null,
      listingFailed: false,
    })).toEqual({ href: '/storage/c1/example-bucket/a%20b/', label: '/storage/c1/example-bucket/a b/' })
  })

  it('末尾が / のパスは、一覧を待たずにそのディレクトリへ移る', () => {
    expect(findOpenTarget({
      connectionId: 'c1',
      input: { kind: 's3', bucket: 'example-bucket', prefix: 'samples/' },
      listing: null,
      listingFailed: false,
    })).toEqual({ href: '/storage/c1/example-bucket/samples/', label: 'example-bucket/samples/' })
  })

  it('一覧の取得に失敗したときは、末尾が / のパスでも移らない', () => {
    expect(findOpenTarget({
      connectionId: 'c1',
      input: { kind: 's3', bucket: 'no-such-bucket', prefix: 'data/' },
      listing: null,
      listingFailed: true,
    })).toBeNull()
  })

  it('末尾に / の無いパスは、一覧に同じ名前のディレクトリがあればそこへ移る', () => {
    expect(findOpenTarget({
      connectionId: 'c1',
      input: { kind: 's3', bucket: 'example-bucket', prefix: 'samples' },
      listing: listing('samples', { directories: ['samples/', 'samples-old/'] }),
      listingFailed: false,
    })).toEqual({ href: '/storage/c1/example-bucket/samples/', label: 'example-bucket/samples/' })
  })

  it('末尾に / の無いパスは、一覧に同じキーのファイルがあればそのプレビューへ移る', () => {
    expect(findOpenTarget({
      connectionId: 'c1',
      input: { kind: 's3', bucket: 'example-bucket', prefix: 'samples/config.yaml' },
      listing: listing('samples/config.yaml', { files: [{ key: 'samples/config.yaml', size: 1, lastModified: null }] }),
      listingFailed: false,
    })?.href).toBe('/storage/c1/example-bucket/samples/?preview=samples%2Fconfig.yaml')
  })

  it('前方一致しかしないときは移らない', () => {
    expect(findOpenTarget({
      connectionId: 'c1',
      input: { kind: 's3', bucket: 'example-bucket', prefix: 'sam' },
      listing: listing('sam', { directories: ['samples/'] }),
      listingFailed: false,
    })).toBeNull()
  })

  it('別の入力の一覧 (入力を変えた直後の古い一覧) では移らない', () => {
    expect(findOpenTarget({
      connectionId: 'c1',
      input: { kind: 's3', bucket: 'example-bucket', prefix: 'samples' },
      listing: listing('sample', { directories: ['samples/'] }),
      listingFailed: false,
    })).toBeNull()
  })
})
