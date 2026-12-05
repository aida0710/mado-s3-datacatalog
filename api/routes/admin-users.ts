import type { Hono, MiddlewareHandler } from 'hono'
import { z } from 'zod'
import type { AuditWriter } from '../lib/audit.js'
import { randomToken } from '../lib/auth-crypto.js'
import { LastActiveAdminError } from '../lib/auth-admin-invariant.js'
import type { CredentialStore } from '../lib/auth-credential-store.js'
import type { UserStore } from '../lib/auth-user-store.js'
import { requirePermission, getRequestPrincipal } from '../lib/rbac.js'
import { principalActor, principalUserId } from '../lib/principal-actor.js'
import { canAdministerUsers } from '../lib/access-token-authority.js'
import { requestMetadata } from '../lib/request-metadata.js'
import { hashPassword } from '../lib/password.js'
import { markAuditChangeCommitted, writeDedicatedAudit } from '../lib/audit-activity.js'
import { apiError, invalidRequest } from '../lib/api-error.js'
import { DisplayName, Email, NewPassword, Username } from '../lib/user-field-schemas.js'
import { normalizeLoginName } from '../lib/auth-user-query.js'

export interface AdminUsersDeps {
  users: UserStore
  credentials: Pick<CredentialStore, 'resetLocalPassword'>
  audit: AuditWriter
  ssoRoleMapping: Record<string, string>
}

const Role = z.string().regex(/^[a-z][a-z0-9_.:-]{0,63}$/)
export const UserCreateBody = z.object({
  username: Username,
  email: Email.nullable().optional(),
  displayName: DisplayName,
  roles: z.array(Role).max(16).default(['viewer']),
  password: NewPassword.optional(),
})
export const UserPatchBody = z.object({
  username: Username.nullable().optional(),
  // SSO の identity を持つ User の email は IdP が正本なので、route で断る。
  email: Email.nullable().optional(),
  displayName: DisplayName.optional(),
  status: z.enum(['active', 'disabled']).optional(),
}).strict()
export const UserRolesBody = z.object({ roles: z.array(Role).max(16) })
export const PasswordResetBody = z.object({ password: NewPassword.optional() })

export function mountAdminUsersRoutes(app: Hono, deps: AdminUsersDeps): void {
  const authorize: MiddlewareHandler = async (c, next) => {
    const principal = getRequestPrincipal(c)
    if (c.req.method !== 'GET' && c.req.method !== 'HEAD' && principal && !canAdministerUsers(principal)) {
      return c.json(apiError('unrestricted_admin_required', 'user administration requires unrestricted administrator permissions'), 403)
    }
    return requirePermission(c.req.method === 'GET' || c.req.method === 'HEAD' ? 'users:read' : 'users:manage')(c, next)
  }
  app.use('/users', authorize)
  app.use('/users/*', authorize)

  app.get('/users', async c => c.json({
    users: await deps.users.listUsers(),
    ssoRoleMapping: deps.ssoRoleMapping,
  }))

  app.post('/users', async c => {
    const principal = getRequestPrincipal(c)!
    const parsed = UserCreateBody.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return c.json(invalidRequest(parsed.error), 400)
    if (!await deps.users.rolesExist(parsed.data.roles)) return c.json(apiError('unknown_role', 'unknown role'), 400)
    const initialPassword = parsed.data.password
    try {
      const user = await deps.users.createUser({
        username: parsed.data.username,
        email: parsed.data.email,
        displayName: parsed.data.displayName,
        roles: parsed.data.roles,
        createdBy: principalUserId(principal),
        localPassword: initialPassword
          ? { hash: await hashPassword(initialPassword), mustChange: true }
          : undefined,
      })
      markAuditChangeCommitted(c)
      await writeDedicatedAudit(c, deps.audit, {
        actor: principalActor(principal), action: 'user.create', outcome: 'success',
        resourceType: 'user', resourceId: user.id,
        details: {
          target: { displayName: user.displayName, username: user.username },
          changes: [{ field: 'roles', label: '権限', before: [], after: parsed.data.roles }],
        },
        ...requestMetadata(c),
      })
      return c.json({ user }, 201)
    } catch (e) {
      if (e instanceof Error && 'code' in e && e.code === '23505') {
        return c.json(apiError('already_exists', 'username or email already exists'), 409)
      }
      throw e
    }
  })

  app.patch('/users/:id', async c => {
    const principal = getRequestPrincipal(c)!
    const id = c.req.param('id')
    if (!z.string().uuid().safeParse(id).success) return c.json(apiError('invalid_request', 'invalid user id'), 400)
    const parsed = UserPatchBody.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return c.json(invalidRequest(parsed.error), 400)
    // 自分を無効にすると、その場で session が切れて自分では戻せない。削除と同じく断る。
    if (parsed.data.status === 'disabled' && id === principalUserId(principal)) {
      return c.json(apiError('cannot_change_own_status', 'cannot disable your own account. Ask another administrator'), 409)
    }
    if (parsed.data.email !== undefined) {
      const current = await deps.users.getUser(id)
      if (!current) return c.json(apiError('not_found', 'user not found'), 404)
      if (current.authMethods.includes('sso') && normalizeLoginName(parsed.data.email) !== current.email) {
        return c.json(apiError('sso_email_managed', 'the email address of an SSO user is managed by the identity provider'), 409)
      }
    }
    let result
    try {
      result = await deps.users.updateUser(id, parsed.data)
    } catch (e) {
      if (e instanceof LastActiveAdminError) {
        return c.json(apiError('last_active_admin', 'cannot disable the last active admin'), 409)
      }
      if (e instanceof Error && 'code' in e && e.code === '23505') {
        return c.json(apiError('already_exists', 'username or email already exists'), 409)
      }
      throw e
    }
    if (!result) return c.json(apiError('not_found', 'user not found'), 404)
    if (result.changedFields.length === 0) return c.json({ user: result.user })
    markAuditChangeCommitted(c)
    const labels = { displayName: '表示名', username: 'ユーザーID', email: 'メールアドレス', status: '状態' } as const
    const changes = result.changedFields.map(field => ({
      field,
      label: labels[field as keyof typeof labels],
      before: result.before[field as keyof typeof result.before],
      after: result.user[field as keyof typeof result.user],
    }))
    await writeDedicatedAudit(c, deps.audit, {
      actor: principalActor(principal), action: 'user.update', outcome: 'success',
      resourceType: 'user', resourceId: id,
      details: {
        target: { displayName: result.before.displayName, username: result.before.username },
        changes,
      },
      ...requestMetadata(c),
    })
    return c.json({ user: result.user })
  })

  app.put('/users/:id/roles', async c => {
    const principal = getRequestPrincipal(c)!
    const id = c.req.param('id')
    if (!z.string().uuid().safeParse(id).success) return c.json(apiError('invalid_request', 'invalid user id'), 400)
    const parsed = UserRolesBody.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return c.json(invalidRequest(parsed.error), 400)
    // 自分の権限を下げると、その場で session が切れて自分では戻せない。削除と同じく断る。
    if (id === principalUserId(principal)) {
      return c.json(apiError('cannot_change_own_roles', 'cannot change your own roles. Ask another administrator'), 409)
    }
    if (!await deps.users.rolesExist(parsed.data.roles)) return c.json(apiError('unknown_role', 'unknown role'), 400)
    let result
    try {
      result = await deps.users.replaceUserRoles(id, parsed.data.roles, principalUserId(principal))
    } catch (error) {
      if (error instanceof LastActiveAdminError) {
        return c.json(apiError('last_active_admin', 'cannot remove the last active admin role'), 409)
      }
      throw error
    }
    if (!result) return c.json(apiError('not_found', 'user not found'), 404)
    if (result.changedFields.length === 0) return c.json({ user: result.user })
    markAuditChangeCommitted(c)
    await writeDedicatedAudit(c, deps.audit, {
      actor: principalActor(principal), action: 'user.roles.update', outcome: 'success',
      resourceType: 'user', resourceId: id,
      details: {
        target: { displayName: result.before.displayName, username: result.before.username },
        changes: [{ field: 'roles', label: '権限', before: result.before.roles, after: result.user.roles }],
      },
      ...requestMetadata(c),
    })
    return c.json({ user: result.user })
  })

  app.post('/users/:id/reset-password', async c => {
    const principal = getRequestPrincipal(c)!
    const id = c.req.param('id')
    if (!z.string().uuid().safeParse(id).success) return c.json(apiError('invalid_request', 'invalid user id'), 400)
    const parsed = PasswordResetBody.safeParse(await c.req.json().catch(() => ({})))
    if (!parsed.success) return c.json(invalidRequest(parsed.error), 400)
    const current = await deps.users.getUser(id)
    if (!current) return c.json(apiError('not_found', 'user not found'), 404)
    if (current.authMethods.includes('sso') && !current.authMethods.includes('local')) {
      return c.json(apiError('sso_password_managed', 'SSO user password is managed by the identity provider'), 409)
    }
    const temporaryPassword = parsed.data.password ?? `Mado-${randomToken(18)}`
    if (!await deps.credentials.resetLocalPassword(id, await hashPassword(temporaryPassword))) {
      return c.json(apiError('not_found', 'user not found'), 404)
    }
    markAuditChangeCommitted(c)
    await writeDedicatedAudit(c, deps.audit, {
      actor: principalActor(principal), action: 'user.password.reset', outcome: 'success',
      resourceType: 'user', resourceId: id,
      details: {
        target: { displayName: current.displayName, username: current.username },
        changes: [{ field: 'password', label: 'パスワード', before: null, after: '再発行・次回変更必須' }],
      },
      ...requestMetadata(c),
    })
    // 自動生成時だけ一度返す。DB/auditには残さない。
    return c.json({ ok: true, temporaryPassword: parsed.data.password ? undefined : temporaryPassword })
  })

  app.delete('/users/:id', async c => {
    const principal = getRequestPrincipal(c)!
    const id = c.req.param('id')
    if (!z.string().uuid().safeParse(id).success) return c.json(apiError('invalid_request', 'invalid user id'), 400)
    if (id === principalUserId(principal)) return c.json(apiError('cannot_delete_self', 'cannot delete your own account'), 409)
    const current = await deps.users.getUser(id)
    if (!current) return c.json(apiError('not_found', 'user not found'), 404)
    try {
      if (!await deps.users.deleteUser(id)) return c.json(apiError('not_found', 'user not found'), 404)
      markAuditChangeCommitted(c)
    } catch (error) {
      if (error instanceof LastActiveAdminError) {
        return c.json(apiError('last_active_admin', 'cannot delete the last active admin'), 409)
      }
      throw error
    }
    await writeDedicatedAudit(c, deps.audit, {
      actor: principalActor(principal), action: 'user.delete', outcome: 'success',
      resourceType: 'user', resourceId: id,
      details: {
        target: { displayName: current.displayName, username: current.username },
        changes: [{ field: 'account', label: 'アカウント', before: '存在', after: '削除' }],
      },
      ...requestMetadata(c),
    })
    return c.json({ ok: true })
  })
}
