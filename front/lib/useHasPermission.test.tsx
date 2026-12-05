import { renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { describe, expect, it } from 'vitest'
import type { InternalApiPermission } from '../../api/shared/access-token-permissions'
import { SignedInAs } from '../tests/SignedInAs'
import { type BuiltInRole } from '../tests/authAsRole'
import { useHasPermission } from './useHasPermission'

function hasPermission(role: BuiltInRole | null, permission: InternalApiPermission): boolean {
  const wrapper = ({ children }: { children: ReactNode }) => role === null ? children : <SignedInAs role={role}>{children}</SignedInAs>
  return renderHook(() => useHasPermission(permission), { wrapper }).result.current
}

// API のルートが求める権限 (readmes:write など) を、ロールのまとめた権限 (content:write など) で満たせるか。
describe('useHasPermission', () => {
  it('README とタグの編集は、内容を編集できるロール (curator・admin) だけが持つ', () => {
    expect(hasPermission('curator', 'readmes:write')).toBe(true)
    expect(hasPermission('curator', 'tags:write')).toBe(true)
    expect(hasPermission('curator', 'tags:delete')).toBe(true)
    expect(hasPermission('admin', 'tags:write')).toBe(true)
    expect(hasPermission('viewer', 'readmes:write')).toBe(false)
    expect(hasPermission('operator', 'tags:write')).toBe(false)
  })

  it('接続の管理と削除、機能の設定は admin だけが持つ', () => {
    expect(hasPermission('admin', 'connections:manage')).toBe(true)
    expect(hasPermission('admin', 'connections:delete')).toBe(true)
    expect(hasPermission('admin', 'settings:manage')).toBe(true)
    expect(hasPermission('curator', 'connections:manage')).toBe(false)
    expect(hasPermission('operator', 'connections:delete')).toBe(false)
    expect(hasPermission('curator', 'settings:manage')).toBe(false)
  })

  it('読むだけの権限は、どのロールも持つ', () => {
    expect(hasPermission('viewer', 'tags:read')).toBe(true)
    expect(hasPermission('viewer', 'connections:read')).toBe(true)
  })

  it('サインインしていなければ、どの権限も持たない', () => {
    expect(hasPermission(null, 'tags:read')).toBe(false)
  })
})
