import { INTERNAL_API_PERMISSION_GROUPS, INTERNAL_API_PERMISSIONS, type InternalApiPermission, type InternalApiPermissionGroup } from '../../api/shared/access-token-permissions'
import { internalPermissionAction, internalPermissionActionLabels, internalPermissionGroupLabels } from './internalPermissionOptions'
import { translate } from './translate'

export function translateInternalPermission(permission: InternalApiPermission): string {
  const resource = permission.split(':')[0]
  const group: InternalApiPermissionGroup = resource === 'service_accounts' ? 'accessTokens' : resource as InternalApiPermissionGroup
  return `${translate(internalPermissionGroupLabels[group])}: ${translate(internalPermissionActionLabels[internalPermissionAction(permission)])}`
}

/**
 * トークンの一覧に出す権限の要約。機能ごとに「Tags: 読み取り・編集・削除」とまとめ、作成ダイアログと
 * 同じ機能の順に並べる。すべての権限があれば「全権限」だけを返す。
 */
export function summarizeInternalPermissions(permissions: readonly InternalApiPermission[]): string[] {
  if (INTERNAL_API_PERMISSIONS.every(permission => permissions.includes(permission))) return [translate('tokenPermissions.all')]
  return (Object.entries(INTERNAL_API_PERMISSION_GROUPS) as Array<[InternalApiPermissionGroup, readonly InternalApiPermission[]]>)
    .flatMap(([group, groupPermissions]) => {
      const actions = groupPermissions.filter(permission => permissions.includes(permission))
        .map(permission => translate(internalPermissionActionLabels[internalPermissionAction(permission)]))
      return actions.length ? [`${translate(internalPermissionGroupLabels[group])}: ${actions.join(translate('tokenPermissions.actionSeparator'))}`] : []
    })
}
