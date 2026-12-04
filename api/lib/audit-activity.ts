import type { Context, MiddlewareHandler } from 'hono'
import type { AuditEventInput, AuditWriter } from './audit.js'
import { getRequestPrincipal } from './rbac.js'
import { principalActor } from './principal-actor.js'
import { requestMetadata } from './request-metadata.js'
import { apiError } from './api-error.js'

interface Activity {
  action: string
  resourceType: string
  resourceId: string | null
  /** Route自身がsuccess auditを書く場合、共通middlewareは失敗・拒否だけ補完する。 */
  dedicatedSuccessAudit?: boolean
}

const AUDIT_CHANGED_KEY = 'madoAuditChanged'
const AUDIT_COMMITTED_KEY = 'madoAuditCommitted'
const DEDICATED_AUDIT_WRITTEN_KEY = 'madoDedicatedAuditWritten'
const AUDIT_DESCRIPTION_KEY = 'madoAuditDescription'

/** 監査の一覧の「対象」の列に出す名前。ID しか残さないと、消した接続などがあとから何だったか分からない。 */
export interface AuditTarget {
  displayName: string
  username?: string | null
}

/** 詳細に「項目: 前 → 後」で出す、変わった値。 */
export interface AuditChange {
  field: string
  label?: string
  before: unknown
  after: unknown
}

export interface AuditDescription {
  target: AuditTarget
  changes?: AuditChange[]
}

/** 成功応答でも永続状態が変わらなかったことを共通監査へ伝える。 */
export function markAuditNoChange(c: Context): void {
  c.set(AUDIT_CHANGED_KEY, false)
}

/**
 * 共通の監査（auditActivity）が成功として残す記録に、対象の名前と変わった値を添える。
 * 変更の前に始めた記録は ID しか知らないので、route が分かった時点で呼ぶ。削除では消す前の名前を渡す。
 */
export function describeAuditActivity(c: Context, description: AuditDescription): void {
  c.set(AUDIT_DESCRIPTION_KEY, description)
}

/** 専用監査routeでdomain変更がcommit済みであることを示す。後続処理が失敗しても
 *  durable intentを捨てず、最低限の成功記録へ確定するために使う。 */
export function markAuditChangeCommitted(c: Context): void {
  c.set(AUDIT_COMMITTED_KEY, true)
}

/**
 * commit 後に、変更の詳細を載せた専用の監査を書く。書き込みに失敗しても投げない。
 * 変更はもう反映済みなので、ここで 500 を返すと利用者は失敗したと思って操作を繰り返し、
 * 一度しか見せない token なども失われる。失敗した場合は、共通 middleware (auditActivity) が
 * 変更前に書いた intent を成功として残すので、監査が 1 件も無い状態にはならない。
 * そのため、この route に auditActivity が掛かっていて、classifyActivity が分類していることが前提。
 */
export async function writeDedicatedAudit(c: Context, audit: AuditWriter, event: AuditEventInput): Promise<void> {
  markAuditChangeCommitted(c)
  try {
    await audit.write(event)
    c.set(DEDICATED_AUDIT_WRITTEN_KEY, true)
  } catch (error) {
    console.error('dedicated audit write failed; keeping the audit intent instead', error)
  }
}

function decoded(value: string | undefined): string | null {
  if (!value) return null
  try { return decodeURIComponent(value) } catch { return value }
}

function pathParts(pathname: string): string[] {
  const path = pathname.replace(/^\/api\/(internal|auth)(?=\/|$)/, '')
  return path.split('/').filter(Boolean)
}

export function classifyActivity(method: string, pathname: string): Activity | null {
  const p = pathParts(pathname)
  const verb = method.toUpperCase()

  if (p[0] === 'connections') {
    if (verb === 'POST' && p.length === 1) return { action: 'connection.create', resourceType: 'connection', resourceId: null }
    if (verb === 'PUT' && p[2] === 'default') return { action: 'connection.default.set', resourceType: 'connection', resourceId: decoded(p[1]) }
    if (verb === 'PUT' && p.length === 2) return { action: 'connection.update', resourceType: 'connection', resourceId: decoded(p[1]) }
    if (verb === 'DELETE' && p.length === 2) return { action: 'connection.delete', resourceType: 'connection', resourceId: decoded(p[1]) }
  }
  if (p[0] === 'tags') {
    if (verb === 'POST' && p.length === 1) return { action: 'tag.create', resourceType: 'tag', resourceId: null }
    if (verb === 'PUT' && p[1]) return { action: 'tag.update', resourceType: 'tag', resourceId: decoded(p[1]) }
    if (verb === 'DELETE' && p[1]) return { action: 'tag.delete', resourceType: 'tag', resourceId: decoded(p[1]) }
  }
  if (p[0] === 'storage' && p[1]) {
    const connectionId = decoded(p[1])
    if (verb === 'PUT' && p[2] === 'readme') return { action: 'storage.readme.update', resourceType: 'connection', resourceId: connectionId }
    if ((verb === 'PUT' || verb === 'DELETE') && p[2] === 'favorites') {
      return { action: verb === 'PUT' ? 'storage.favorite.add' : 'storage.favorite.remove', resourceType: 'storage_path', resourceId: `${connectionId}/${decoded(p[3]) ?? ''}` }
    }
    if ((verb === 'PUT' || verb === 'DELETE') && p[2] === 'tags') {
      return { action: verb === 'PUT' ? 'storage.tag.assign' : 'storage.tag.remove', resourceType: 'storage_path', resourceId: connectionId }
    }
    if (verb === 'POST' && p[2] === 'scan') return { action: 'storage.scan.start', resourceType: 'connection', resourceId: connectionId }
    if (verb === 'POST' && p[2] === 'capacity' && p[3] === 'scan') {
      return { action: 'storage.capacity.scan.start', resourceType: 'connection', resourceId: connectionId }
    }
  }
  if (verb === 'PUT' && p[0] === 'settings' && p[1]) {
    return { action: 'setting.update', resourceType: 'setting', resourceId: decoded(p[1]) }
  }
  if (verb === 'POST' && p[0] === 'pricing' && p[1] === 'refresh') {
    return { action: 'pricing.refresh', resourceType: 'pricing', resourceId: null }
  }
  if (verb === 'POST' && p[0] === 'jobs' && p[1] && p[2] === 'cancel') {
    return { action: 'job.cancel', resourceType: 'job', resourceId: decoded(p[1]) }
  }
  // これらのルートは、成功した変更をもっと詳しい内容で既に記録している。
  if (p[0] === 'access-tokens' && ['POST', 'PATCH', 'DELETE'].includes(verb)) {
    return { action: 'access_token.manage', resourceType: 'access_token', resourceId: decoded(p[1]), dedicatedSuccessAudit: true }
  }
  if (p[0] === 'users' && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(verb)) {
    return { action: 'user.manage', resourceType: 'user', resourceId: decoded(p[1]), dedicatedSuccessAudit: true }
  }
  if (verb === 'PUT' && p[0] === 'profile') {
    return { action: 'auth.profile.update', resourceType: 'user', resourceId: null, dedicatedSuccessAudit: true }
  }
  if (verb === 'POST' && p[0] === 'change-password') {
    return { action: 'auth.password.change', resourceType: 'user', resourceId: null, dedicatedSuccessAudit: true }
  }
  return null
}

export function auditActivity(audit: AuditWriter): MiddlewareHandler {
  return async (c, next) => {
    const activity = classifyActivity(c.req.method, c.req.path)
    if (!activity) return next()
    const principal = getRequestPrincipal(c)
    if (!principal) return c.json(apiError('authentication_required', 'unauthorized'), 401)

    const metadata = requestMetadata(c)
    const intentId = await audit.start({
      actor: principalActor(principal),
      action: activity.action,
      resourceType: activity.resourceType,
      resourceId: activity.resourceId,
      details: { method: c.req.method, state: 'started' },
      ...metadata,
    })

    // 変更は commit 済みなのに、それを詳しく書いた専用の監査が無い状態。intent を成功として残す。
    const committedWithoutDedicatedAudit = () =>
      c.get(AUDIT_COMMITTED_KEY) === true && c.get(DEDICATED_AUDIT_WRITTEN_KEY) !== true
    // 成功として残すときに、route が添えた対象の名前と変わった値を足す。
    const withDescription = (details: Record<string, unknown>) => {
      const description = c.get(AUDIT_DESCRIPTION_KEY) as AuditDescription | undefined
      return description ? { ...details, ...description } : details
    }

    try {
      await next()
    } catch (error) {
      if (committedWithoutDedicatedAudit()) {
        await audit.finish(intentId, 'success', withDescription({
          method: c.req.method, state: 'committed', completionInterrupted: true,
        })).catch(auditError => console.error('committed audit intent completion failed', auditError))
      } else {
        await audit.discard(intentId).catch(auditError => console.error('audit intent discard failed', auditError))
      }
      throw error
    }

    const status = c.res.status
    const outcome = status >= 200 && status < 400 ? 'success'
      : status === 401 || status === 403 ? 'denied' : 'failure'
    const changed = c.get(AUDIT_CHANGED_KEY) !== false
    if (committedWithoutDedicatedAudit()) {
      await audit.finish(intentId, 'success', withDescription({
        method: c.req.method, status, state: 'committed',
        ...(outcome === 'success' ? { dedicatedAuditMissing: true } : { completionInterrupted: true }),
      })).catch(error => console.error('committed audit intent completion failed', error))
    } else if (outcome !== 'success' || !changed || activity.dedicatedSuccessAudit) {
      await audit.discard(intentId).catch(error => console.error('audit intent discard failed', error))
    } else {
      await audit.finish(intentId, outcome, withDescription({
        method: c.req.method, status, state: 'completed',
      })).catch(error => console.error('audit intent completion failed', error))
    }
  }
}
