import { useHasPermission } from './useHasPermission'

/**
 * 対象へのタグの割り当てを変えられるか。付けるのは tags:write、外すのは tags:delete (API の検査と同じ)。
 * どちらも無ければ、行のメニューに「タグを付ける」を出さない。開いても今のタグを見るだけになり、
 * それは行のタグの表示で足りるため。
 */
export function useCanEditTagAssignments(): boolean {
  const canAssign = useHasPermission('tags:write')
  const canUnassign = useHasPermission('tags:delete')
  return canAssign || canUnassign
}
