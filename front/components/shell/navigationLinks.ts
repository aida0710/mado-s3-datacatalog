import { HardDrive, Settings, type LucideIcon } from 'lucide-react'
import { translate } from '../../i18n/translate'

export interface NavigationLink {
  to: string
  label: string
  icon: LucideIcon
}

/** 左のサイドバー (狭い画面ではドロワー) に並べる画面。 */
export const NAVIGATION_LINKS: readonly NavigationLink[] = [
  { to: '/storage', get label() { return translate('section.storage') }, icon: HardDrive },
  { to: '/settings', get label() { return translate('section.settings') }, icon: Settings },
]

/** 今の画面がこのリンクの配下か。 */
export function isCurrentLink(to: string, pathname: string): boolean {
  return pathname === to || pathname.startsWith(`${to}/`)
}
