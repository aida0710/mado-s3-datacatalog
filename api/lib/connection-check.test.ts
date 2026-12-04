import { describe, expect, it } from 'vitest'
import { describeCheckFailure } from './connection-check.js'

const networkError = (code: string) => Object.assign(new Error(`connect ${code} 192.0.2.10:9000`), { code })

describe('接続の確認の失敗の文', () => {
  it('ストレージがキーを拒んだら auth_failed で、HTTP の status と S3 のエラー名を添える', () => {
    const result = describeCheckFailure(Object.assign(new Error('The AWS Access Key Id you provided does not exist'), {
      name: 'SignatureDoesNotMatch', $metadata: { httpStatusCode: 403 },
    }))
    expect(result).toEqual({
      ok: false,
      reason: 'auth_failed',
      message: 'the storage rejected the access key (HTTP 403 SignatureDoesNotMatch); check the access key ID and the secret access key',
    })
  })

  it('それ以外の HTTP の失敗は storage_error で、upstream の文は返さない', () => {
    const result = describeCheckFailure(Object.assign(new Error('internal detail with a host name'), {
      name: 'InternalError', $metadata: { httpStatusCode: 500 },
    }))
    expect(result).toEqual({ ok: false, reason: 'storage_error', message: 'the storage returned HTTP 500 InternalError to ListBuckets' })
  })

  it('名前を解決できないと unreachable で、そう書く', () => {
    expect(describeCheckFailure(networkError('ENOTFOUND')))
      .toEqual({ ok: false, reason: 'unreachable', message: 'could not resolve the endpoint host (ENOTFOUND)' })
  })

  it('つながらないと unreachable で、Node のエラーコードだけを添える', () => {
    const result = describeCheckFailure(networkError('ECONNREFUSED'))
    expect(result).toEqual({ ok: false, reason: 'unreachable', message: 'could not connect to the endpoint (ECONNREFUSED)' })
    expect(result.message).not.toContain('192.0.2.10')
  })

  it('名前が使えないアドレスにしか解決されないと blocked_endpoint', () => {
    expect(describeCheckFailure(networkError('EADDRNOTALLOWED')).reason).toBe('blocked_endpoint')
  })

  it('時間切れは unreachable', () => {
    expect(describeCheckFailure(Object.assign(new Error('timeout'), { name: 'TimeoutError' })))
      .toEqual({ ok: false, reason: 'unreachable', message: 'the endpoint did not respond in time' })
  })

  it('S3 でない応答は、エンドポイントを見直すよう伝える', () => {
    expect(describeCheckFailure(new Error('Deserialization error: to see the raw response, inspect the hidden field')))
      .toEqual({ ok: false, reason: 'storage_error', message: 'the endpoint did not answer like an S3 server; check the endpoint URL' })
  })
})
