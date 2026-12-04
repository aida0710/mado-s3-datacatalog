import type { Context, Hono } from 'hono'
import { detectArchive, extractTarEntry, tarScanByteLimit } from '../lib/tar-stream.js'
import type { TarIndexCache } from '../lib/tar-index-cache.js'
import { parseByteRange } from '../lib/byte-range.js'
import { entryContentType } from '../lib/preview-mime.js'
import { resolveObjectOrFail, type GetStorage, type ObjectRequest } from './_storageRequest.js'
import { openObject, storageError, streamObject, type ObjectLocation } from './_storageResponse.js'
import { apiError } from '../lib/api-error.js'

interface TarEntryRouteDeps {
  getStorage: GetStorage
  maxBytes: number
  /** tar.xz で、エントリに着くまでに解凍する上限 (MDC_PREVIEW_TARXZ_BYTE_LIMIT)。 */
  xzScanByteLimit: number
  tarIndexes: TarIndexCache
}

// どのアーカイブの中を探したかも文に入れる。共有 URL の先が変わったときに、何が無いのかを読めるようにする。
function entryNotFound(c: Context, object: ObjectLocation, entryName: string): Response {
  return c.json({
    ...apiError('not_found', `entry not found: ${entryName} in s3://${object.bucket}/${object.key}`), entry: entryName,
  }, 404)
}

function parsePositiveInteger(raw: string | undefined): number | null {
  if (raw == null) return null
  const value = Number(raw)
  return Number.isSafeInteger(value) && value > 0 ? value : null
}

async function streamTarEntry(c: Context, object: ObjectRequest, options: {
  entryName: string
  headBytes: number | null
  tarIndexes: TarIndexCache
}): Promise<Response> {
  const signal = c.req.raw.signal
  const archive = await options.tarIndexes.open({ ...object, signal })
  try {
    const entry = await archive.index.find(options.entryName, signal)
    if (!entry) return entryNotFound(c, object, options.entryName)
    if (entry.type !== 'file') return c.json(apiError('entry_not_file', 'entry is not a regular file'), 400)
    if (entry.bodyOffset + entry.size > archive.size) throw new Error('incomplete tar entry')

    const rangeHeader = options.headBytes == null && c.req.method === 'GET' ? c.req.header('Range') : undefined
    const range = rangeHeader ? parseByteRange(rangeHeader, entry.size) : null
    if (rangeHeader && !range) {
      return new Response(null, { status: 416, headers: {
        'Content-Range': `bytes */${entry.size}`, 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, no-store',
      } })
    }
    const start = range?.start ?? 0
    const end = range?.end ?? Math.min(options.headBytes ?? entry.size, entry.size) - 1
    const contentLength = Math.max(0, end - start + 1)
    const headers: Record<string, string> = {
      'Content-Type': entryContentType(entry.name),
      'Content-Length': String(contentLength),
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'private, no-store',
    }
    if (range) headers['Content-Range'] = `bytes ${start}-${end}/${entry.size}`
    // 先頭だけを返すときは、テキストのプレビューと同じヘッダーで打ち切りと全体の大きさを伝える。
    if (options.headBytes != null) {
      if (end + 1 < entry.size) headers['X-Preview-Truncated'] = '1'
      headers['X-Preview-Total-Bytes'] = String(entry.size)
    }
    const status = range ? 206 : 200
    if (c.req.method === 'HEAD' || contentLength === 0) return new Response(null, { status, headers })

    const archiveStart = entry.bodyOffset + start
    const archiveEnd = entry.bodyOffset + end
    const opened = await openObject(c, object, { range: `bytes=${archiveStart}-${archiveEnd}`, etag: archive.etag, signal })
    if (opened instanceof Response) return opened
    // tar全体のContent-Rangeではなく、エントリ自身の範囲をブラウザへ返す。
    if (opened.contentRange !== `bytes ${archiveStart}-${archiveEnd}/${archive.size}` || opened.contentLength !== contentLength) {
      opened.body.destroy()
      throw new Error('storage did not return the requested entry range')
    }
    return streamObject({ ...opened, contentRange: headers['Content-Range'] }, headers)
  } finally { archive.release() }
}

export function mountStorageTarEntryRoute(app: Hono, deps: TarEntryRouteDeps): void {
  app.on(['GET', 'HEAD'], '/storage/:connectionId/preview/tar-entry', async c => {
    const object = await resolveObjectOrFail(c, deps.getStorage)
    if (object instanceof Response) return object
    const entryName = c.req.query('entry')
    if (!entryName) return c.json(apiError('invalid_request', 'bucket, key and entry are required'), 400)
    const kind = detectArchive(object.key)
    if (!kind) return c.json(apiError('unsupported_archive', 'unsupported archive extension'), 400)
    const requestedHeadBytes = parsePositiveInteger(c.req.query('maxBytes'))
    const headBytes = requestedHeadBytes == null ? null : Math.min(requestedHeadBytes, deps.maxBytes)

    try {
      if (kind === 'tar') return await streamTarEntry(c, object, { entryName, headBytes, tarIndexes: deps.tarIndexes })

      const opened = await openObject(c, object)
      if (opened instanceof Response) return opened
      const extracted = await extractTarEntry({
        source: opened.body, kind, entryName, byteLimit: headBytes ?? deps.maxBytes,
        scanByteLimit: tarScanByteLimit(kind, deps.xzScanByteLimit),
      })
      if (!extracted) return entryNotFound(c, object, entryName)
      if (extracted.truncated && headBytes == null) {
        return c.json({
          ...apiError('preview_limit_exceeded', `entry exceeds preview limit (${deps.maxBytes} bytes)`),
          limitBytes: deps.maxBytes,
        }, 413)
      }
      const body = new Uint8Array(extracted.buffer)
      return new Response(body, { headers: {
        'Content-Type': entryContentType(entryName),
        'Content-Length': String(body.byteLength),
        'Cache-Control': 'private, no-store',
        ...(extracted.truncated ? { 'X-Preview-Truncated': '1' } : {}),
        ...(headBytes != null ? { 'X-Preview-Total-Bytes': String(extracted.sizeBytes) } : {}),
      } })
    } catch (error) {
      return storageError(c, error, object)
    }
  })
}
