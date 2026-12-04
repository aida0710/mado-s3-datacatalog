import { describe, expect, it } from 'vitest'
import { explainStorageError } from './storageError.js'
import { BlockedEndpointError } from './endpoint-policy.js'

describe('explainStorageError', () => {
  it('NoSuchKeyを秘密を含まない404へ変換する', () => {
    const r = explainStorageError({ name: 'NoSuchKey', $metadata: { httpStatusCode: 404 } })
    expect(r).toEqual({ status: 404, code: 'not_found', message: 'storage object not found' })
  })

  it('upstream 5xx → 502。HTTP status を頭に付ける', () => {
    const r = explainStorageError({ $metadata: { httpStatusCode: 503 }, message: 'Service Unavailable' })
    expect(r?.status).toBe(502)
    expect(r?.message).toBe('storage service error')
  })

  it('403の生messageをclientへ漏らさない', () => {
    const r = explainStorageError({
      name: 'AccessDenied',
      message: 'Access Denied for arn:aws:iam::000000000000:user/example',
      $metadata: { httpStatusCode: 403 },
    })
    expect(r?.message).not.toContain('arn:')
  })

  it('キーIDが違うと、S3 の停止と見分けられるコードとキーを直す案内になる', () => {
    const r = explainStorageError({ name: 'InvalidAccessKeyId', $metadata: { httpStatusCode: 403 } })
    expect(r?.status).toBe(502)
    expect(r?.code).toBe('storage_access_denied')
    expect(r?.message).toContain('(InvalidAccessKeyId)')
    expect(r?.message).toContain('access key ID in the connection settings')
  })

  it('シークレットが違うと、シークレットを直す案内になる', () => {
    const r = explainStorageError({ name: 'SignatureDoesNotMatch', $metadata: { httpStatusCode: 403 } })
    expect(r?.code).toBe('storage_access_denied')
    expect(r?.message).toContain('secret access key in the connection settings')
  })

  it('AccessDenied はキーの誤りと決めつけず、バケットへの権限を確かめる案内になる', () => {
    const r = explainStorageError({ name: 'AccessDenied', $metadata: { httpStatusCode: 403 } })
    expect(r?.code).toBe('storage_access_denied')
    expect(r?.message).toContain('(AccessDenied)')
    expect(r?.message).toContain('allowed to access this bucket')
  })

  it('名前の分からない403は、上流の名前を文に入れずに403だと伝える', () => {
    const r = explainStorageError({ name: '<script>', $metadata: { httpStatusCode: 403 } })
    expect(r?.code).toBe('storage_access_denied')
    expect(r?.message).toContain('(HTTP 403)')
    expect(r?.message).not.toContain('<script>')
  })

  it('バケットが無い404は、オブジェクトが無い404と別のコードにする', () => {
    const r = explainStorageError({ name: 'NoSuchBucket', $metadata: { httpStatusCode: 404 } })
    expect(r).toEqual({ status: 404, code: 'bucket_not_found', message: 'bucket not found' })
  })

  // 実機 (R2 に不正な資格情報) で出た形。助言を足すと実態とずれるので出さない。
  it('$metadata が無くても $response 付きなら S3 由来として扱う', () => {
    const r = explainStorageError({
      name: 'InvalidArgument',
      message: 'Credential access key has length 21, should be 32',
      $response: { body: '...' },
    })
    expect(r?.message).toBe('storage request failed')
  })

  // パーサの例外文がそのまま来る。原因を決めつけず、見たままを出す。
  it('XML パース失敗はパーサの文面をそのまま出す', () => {
    const r = explainStorageError({
      message: "Expected closing tag 'hr' instead of closing tag 'body'.:6:1",
    })
    expect(r?.message).toBe('storage request failed')
  })

  it('明らかに S3 関連でないエラー → null (呼び出し元に判断委譲)', () => {
    expect(explainStorageError({ message: 'some random non-storage error' })).toBeNull()
    expect(explainStorageError(new Error('totally unrelated'))).toBeNull()
  })

  it('canonical requestを含み得る長文を返さない', () => {
    const r = explainStorageError({
      $metadata: { httpStatusCode: 400 },
      message: 'x'.repeat(2000),
    })
    expect(r?.message).toBe('storage request failed')
  })

  it('S3 がバケット名を受け付けない 400 は、500 にせず直し方の分かる 400 にする', () => {
    expect(explainStorageError({ name: 'InvalidBucketName', $metadata: { httpStatusCode: 400 } })).toEqual({
      status: 400, code: 'invalid_request', message: 'the storage does not accept this bucket name (InvalidBucketName)',
    })
  })

  it('入力の誤りと分からない 400 (署名の地域の誤りなど) は storage_request_failed のまま', () => {
    expect(explainStorageError({ name: 'AuthorizationHeaderMalformed', $metadata: { httpStatusCode: 400 } }))
      .toMatchObject({ status: 500, code: 'storage_request_failed' })
  })

  it('拒否するアドレスを指す接続先は、内部エラーではなく直し方の分かる 409 にする', () => {
    const explained = explainStorageError(new BlockedEndpointError('conn000001'))
    expect(explained?.status).toBe(409)
    expect(explained?.code).toBe('blocked_endpoint')
    expect(explained?.message).toContain('fix the endpoint')
  })
})
