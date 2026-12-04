import { Navigate, NavLink, Route, Routes } from 'react-router-dom'
import NotFoundPage from './NotFoundPage'
import AccessTokensPage from './AccessTokensPage'
import AuditPage from './AuditPage'
import UsersPage from './UsersPage'
import { useAuth } from '../lib/auth-context'
import { useLocale } from '../i18n/useLocale'
import { translate } from '../i18n/translate'

export default function AdminPage() {
  useLocale()
  const { user } = useAuth()
  const canUsers = user?.permissions.includes('users:manage') ?? false
  const canTokens = user?.permissions.includes('service_accounts:manage') ?? false
  const canAudit = user?.permissions.includes('audit:read') ?? false
  const defaultPath = canUsers ? 'users' : canTokens ? 'tokens' : 'audit'

  if (!canUsers && !canTokens && !canAudit) {
    return <Navigate to="/settings/account" replace />
  }

  return (
    <div className="admin-page">
      <nav className="tabs access-tabs" aria-label={translate('section.access')}>
        {canUsers && <NavLink to="/settings/access/users" className="tab">{translate('section.users')}</NavLink>}
        {canTokens && <NavLink to="/settings/access/tokens" className="tab">{translate('section.accessTokens')}</NavLink>}
        {canAudit && <NavLink to="/settings/access/audit" className="tab">{translate('section.audit')}</NavLink>}
      </nav>
      <Routes>
        <Route index element={<Navigate to={defaultPath} replace />} />
        <Route path="users" element={canUsers ? <UsersPage /> : <Navigate to={defaultPath} replace />} />
        <Route path="tokens" element={canTokens ? <AccessTokensPage /> : <Navigate to={defaultPath} replace />} />
        <Route path="audit" element={canAudit ? <AuditPage /> : <Navigate to={defaultPath} replace />} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </div>
  )
}
