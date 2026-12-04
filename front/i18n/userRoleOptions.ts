import { translate } from './translate'

// ユーザーの権限（Role）の選択肢。name は一覧に出す短い名前で、日本語の画面でも英語のまま。
// label は選択肢の名前、help は選んだ権限でできること。
export const ROLE_OPTIONS = [
  { id: 'viewer', name: 'Viewer', get label() { return translate('adminPage.viewerReadOnly') }, get help() { return translate('adminPage.canBrowseStorage') } },
  { id: 'curator', name: 'Curator', get label() { return translate('adminPage.curatorEditContent') }, get help() { return translate('adminPage.canBrowseAndEditReadmesAndTags') } },
  { id: 'operator', name: 'Operator', get label() { return translate('adminPage.operatorRunJobs') }, get help() { return translate('adminPage.canBrowseRunScansUpdatePricingAndAbort') } },
  { id: 'admin', name: 'Admin', get label() { return translate('adminPage.adminFullAdministration') }, get help() { return translate('adminPage.canManageEverythingIncludingConnectionsSettingsUsersApi') } },
] as const

export type RoleId = (typeof ROLE_OPTIONS)[number]['id']

export function roleOption(id: string) {
  return ROLE_OPTIONS.find(option => option.id === id)
}

/** 一覧の権限の列の表記。組み込みでない Role は ID のまま出す。 */
export function roleName(id: string): string {
  return roleOption(id)?.name ?? id
}
