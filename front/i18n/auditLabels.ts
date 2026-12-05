import { INTERNAL_API_PERMISSIONS, type InternalApiPermission } from '../../api/shared/access-token-permissions'
import type { AuditCategory } from '../../api/shared/audit-categories'
import { fmtDateTime } from '../lib/format'
import { summarizeInternalPermissions } from './translateInternalPermission'
import { tokenConnectionLabels, type TokenConnection } from './tokenConnectionLabels'
import { roleName } from './userRoleOptions'
import { translate } from './translate'

// 監査ログの画面に出す、操作・操作の種類・変わった値の表記。

export const ACTION_LABELS: Record<string, string> = {
  get 'access_token.create'() { return translate('accessTokens.audit.create') },
  get 'access_token.update'() { return translate('accessTokens.audit.update') },
  get 'access_token.enable'() { return translate('accessTokens.audit.enable') },
  get 'access_token.disable'() { return translate('accessTokens.audit.disable') },
  get 'access_token.regenerate'() { return translate('accessTokens.audit.regenerate') },
  get 'access_token.delete'() { return translate('accessTokens.audit.delete') },
  get 'access_token.manage'() { return translate('accessTokens.audit.manage') },
  get 'auth.password.change'() { return translate('adminPage.changePassword') },
  get 'auth.profile.update'() { return translate('adminPage.updateAccountSettings') },
  get 'auth.bootstrap_admin'() { return translate('adminPage.createInitialAdministrator') },
  get 'auth.oidc.session_revoke'() { return translate('adminPage.revokeSsoSession') },
  get 'auth.oidc.sync'() { return translate('adminPage.syncSsoAccountInformation') },
  get 'connection.create'() { return translate('common.addConnection') },
  get 'connection.update'() { return translate('adminPage.updateConnection') },
  get 'connection.delete'() { return translate('common.deleteConnection') },
  get 'connection.default.set'() { return translate('adminPage.changeDefaultConnection') },
  // Team note をやめる前の記録。過去の行を読めるよう、名前を残す。
  get 'note.update'() { return translate('adminPage.saveSharedNote') },
  get 'note.read'() { return translate('adminPage.viewSharedNote') },
  get 'storage.readme.update'() { return translate('adminPage.saveReadme') },
  get 'storage.readme.read'() { return translate('adminPage.viewReadme') },
  get 'storage.scan.start'() { return translate('adminPage.startScan') },
  get 'storage.capacity.scan.start'() { return translate('adminPage.startCapacityMeasurement') },
  get 'storage.tag.assign'() { return translate('adminPage.assignTag') },
  get 'storage.tag.remove'() { return translate('adminPage.removeTag') },
  get 'storage.favorite.add'() { return translate('adminPage.addToFavorites') },
  get 'storage.favorite.remove'() { return translate('adminPage.removeFromFavorites') },
  get 'storage.download.raw'() { return translate('adminPage.downloadFile') },
  get 'storage.download.tar'() { return translate('adminPage.downloadArchive') },
  get 'storage.download.tar-entry'() { return translate('adminPage.downloadArchiveEntry') },
  get 'storage.preview.text'() { return translate('adminPage.viewText') },
  get 'storage.preview.image'() { return translate('adminPage.viewImage') },
  get 'tag.create'() { return translate('adminPage.createTag') },
  get 'tag.update'() { return translate('adminPage.updateTag') },
  get 'tag.delete'() { return translate('common.deleteTag') },
  get 'setting.update'() { return translate('adminPage.updateSettings') },
  get 'pricing.refresh'() { return translate('adminPage.updatePricing') },
  get 'job.cancel'() { return translate('adminPage.abortJob') },
  get 'service_account.create'() { return translate('adminPage.createServiceAccount') },
  get 'service_account.update'() { return translate('adminPage.updateServiceAccount') },
  get 'service_account.key.issue'() { return translate('adminPage.issueApiKey') },
  get 'service_account.key.revoke'() { return translate('adminPage.revokeApiKey') },
  get 'user.create'() { return translate('adminPage.createUser') },
  get 'user.update'() { return translate('adminPage.updateUser') },
  get 'user.roles.update'() { return translate('adminPage.updateUserPermissions') },
  get 'user.password.reset'() { return translate('adminPage.resetPassword') },
  get 'user.delete'() { return translate('adminPage.deleteUser') },
  get 'user.manage'() { return translate('adminPage.userOperations') },
  get 'service_account.manage'() { return translate('adminPage.serviceAccountOperations') },
}

// 操作の種類の選択肢。操作をする画面の区分の名前で出す。
export const AUDIT_CATEGORY_LABELS: Record<AuditCategory, string> = {
  get users() { return translate('adminPage.auditCategoryUsersAndAccount', { value0: translate('section.users'), value1: translate('section.account') }) },
  get accessTokens() { return translate('section.accessTokens') },
  get connections() { return translate('section.connections') },
  get tags() { return translate('tokenPermissions.group.tags') },
  get readme() { return translate('tokenPermissions.group.readmes') },
  get features() { return translate('section.features') },
  get storage() { return translate('section.storage') },
}

// 状態は、それぞれの一覧の札と同じ表記にする。
const USER_STATUS_LABEL_KEYS = { active: 'adminPage.active', disabled: 'adminPage.disabled' } as const
const TOKEN_STATUS_LABEL_KEYS = { active: 'accessTokens.active', disabled: 'accessTokens.disabled', expired: 'accessTokens.expired' } as const
type StatusLabelKey = (typeof USER_STATUS_LABEL_KEYS)[keyof typeof USER_STATUS_LABEL_KEYS]
  | (typeof TOKEN_STATUS_LABEL_KEYS)[keyof typeof TOKEN_STATUS_LABEL_KEYS]

function statusLabel(resourceType: string | null, status: string): string | null {
  const labels: Partial<Record<string, StatusLabelKey>> = resourceType === 'access_token' ? TOKEN_STATUS_LABEL_KEYS : USER_STATUS_LABEL_KEYS
  const key = labels[status]
  return key ? translate(key) : null
}

function isInternalApiPermission(value: unknown): value is InternalApiPermission {
  return INTERNAL_API_PERMISSIONS.includes(value as InternalApiPermission)
}

function formatPlainValue(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—'
  if (Array.isArray(value)) return value.length ? value.map(formatPlainValue).join(', ') : '—'
  if (typeof value === 'object') return JSON.stringify(value)
  return String(value)
}

/** 監査の詳細の値を書くのに使う、記録の外の情報。 */
export interface AuditValueContext {
  resourceType: string | null
  /** 接続の ID から名前を引く表。読めないあいだは null で、ID のまま出す。 */
  connectionNames: ReadonlyMap<string, string> | null
}

function isStringArray(values: unknown[]): values is string[] {
  return values.every(value => typeof value === 'string')
}

// API はトークンの許可する接続を「名前 (ID)」で残す (api/lib/access-token-audit.ts)。名前を引けなかった値と、
// 名前を残す前の記録は ID だけ。ID は空白と括弧を含まないので、末尾の「 (ID)」で見分ける。
const RECORDED_CONNECTION = /^(?<name>.+) \((?<id>[^()\s]+)\)$/s

function recordedConnection(value: string): TokenConnection {
  const groups = RECORDED_CONNECTION.exec(value)?.groups
  return groups?.id ? { id: groups.id, recordedName: groups.name } : { id: value }
}

// 英語では機能の中の区切りも「, 」(Read, Edit) なので、機能の境目は別の記号にする。
const PERMISSION_GROUP_SEPARATOR = ' / '

/** 変わった値を、その項目を編集する画面と同じ表記で出す。知らない項目は値をそのまま出す。 */
export function formatAuditChangeValue(input: AuditValueContext & { field: string; value: unknown }): string {
  const { resourceType, field, value } = input
  if (value === null || value === undefined || value === '') return '—'
  const values: unknown[] = Array.isArray(value) ? value : [value]
  // トークンの一覧と同じく、機能ごとに「Tags: 読み取り・編集」とまとめ、作成ダイアログの機能の順に並べる。
  if (field === 'permissions' && values.every(isInternalApiPermission)) {
    return summarizeInternalPermissions(values).join(PERMISSION_GROUP_SEPARATOR)
  }
  if (field === 'roles') return values.map(role => roleName(String(role))).join(', ')
  // トークンの一覧と同じく今の接続の名前で出す。消した接続は、記録に残っている名前 (無ければ ID) に「見つかりません」を添える。
  if (field === 'connections' && isStringArray(values)) return tokenConnectionLabels(values.map(recordedConnection), input.connectionNames)
  if (field === 'expiresAt' && typeof value === 'string') return fmtDateTime(value)
  if (field === 'status' && typeof value === 'string') return statusLabel(resourceType, value) ?? value
  return formatPlainValue(value)
}

// 詳細に並べない項目。監査の仕組みが残す記録の状態（HTTP の method・status など）と、
// 以前のトークンの記録にある内部の値（scopes・revision）。どちらも操作の中身ではない。
const HIDDEN_DETAIL_KEYS = new Set([
  'target', 'changes', 'method', 'status', 'state', 'completionInterrupted', 'dedicatedAuditMissing', 'keyId', 'scopes', 'revision',
])

/** 変わった値（changes）が無い記録で、詳細に並べる項目と値。 */
export function otherAuditDetails(input: AuditValueContext & { details: Record<string, unknown> | null }): Array<[string, string]> {
  const { details, ...context } = input
  return Object.entries(details ?? {})
    .filter(([key]) => !HIDDEN_DETAIL_KEYS.has(key))
    .map(([key, value]) => [key, formatAuditChangeValue({ ...context, field: key, value })])
}
