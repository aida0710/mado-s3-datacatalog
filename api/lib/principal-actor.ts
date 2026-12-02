import type { RequestPrincipal } from './auth-types.js'
import type { AuditActor } from './audit.js'

export function principalActor(principal: RequestPrincipal): AuditActor {
  return principal.kind === 'user' ? { type: 'user', userId: principal.user.id }
    : { type: 'service_account', serviceAccountId: principal.serviceAccountId, keyId: principal.keyId }
}

export function principalUserId(principal: RequestPrincipal | null): string | null {
  return principal?.kind === 'user' ? principal.user.id : null
}

export function principalEditor(principal: RequestPrincipal): string {
  return principal.kind === 'user' ? principal.user.signatureName : principal.tokenName
}

/** 1人ごとの上限で数えるときの、要求した人の名前。ログインした人と、トークンのService Account。 */
export function principalOwnerKey(principal: RequestPrincipal): string {
  return principal.kind === 'user' ? `user:${principal.user.id}` : `service_account:${principal.serviceAccountId}`
}
