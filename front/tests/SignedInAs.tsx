import type { ReactNode } from 'react'
import { AuthContext } from '../lib/auth-context'
import { authAsRole, type BuiltInRole } from './authAsRole'

/** children をそのロールでサインインした状態で描く。 */
export function SignedInAs({ role, children }: { role: BuiltInRole; children: ReactNode }) {
  return <AuthContext.Provider value={authAsRole(role)}>{children}</AuthContext.Provider>
}
