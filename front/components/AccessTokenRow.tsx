import { useRef } from 'react'
import { MoreHorizontal } from 'lucide-react'
import { fmtDateTimeWithSeconds } from '../lib/format'
import { useLocale } from '../i18n/useLocale'
import { translate } from '../i18n/translate'
import { summarizeInternalPermissions } from '../i18n/translateInternalPermission'
import type { AccessToken } from '../types/accessTokens'

const statusLabels = { active: 'accessTokens.active', disabled: 'accessTokens.disabled', expired: 'accessTokens.expired' } as const
const statusClasses = { active: 'status-success', disabled: 'status-neutral', expired: 'status-attention' }

/** 許可する接続を名前で並べる。名前の表を読めないあいだは ID を出す。 */
function connectionLabels(connections: readonly string[], connectionNames: ReadonlyMap<string, string> | null): string {
  if (connections.includes('*')) return translate('accessTokens.allConnections')
  if (!connectionNames) return connections.join(', ')
  return connections.map(id => connectionNames.get(id) ?? translate('accessTokens.connectionNotFound', { value0: id })).join(', ')
}

export function AccessTokenRow({ token, connectionNames, busy, onEdit, onRegenerate, onDelete, onToggle }: {
  token: AccessToken
  connectionNames: ReadonlyMap<string, string> | null
  busy: boolean
  onEdit: () => void
  onRegenerate: () => void
  onDelete: () => void
  onToggle: () => void
}) {
  useLocale()
  const actions = useRef<HTMLDetailsElement>(null)
  function selectAction(action: () => void) {
    if (actions.current) {
      actions.current.open = false
      actions.current.querySelector('summary')?.focus()
    }
    action()
  }
  return (
    <article className="access-token-row" aria-label={token.name}>
      <div className="access-token-identity">
        <h3>{token.name}</h3>
        {token.description && <p className="muted">{token.description}</p>}
        <code className="muted">{token.tokenPrefix}…</code>
      </div>
      <div className="access-token-grants">
        <div className="access-token-scope-list">
          {summarizeInternalPermissions(token.permissions).map(summary => <span className="chip" key={summary}>{summary}</span>)}
        </div>
        {token.connections.length > 0 && <p className="muted">{translate('accessTokens.connections')}: {connectionLabels(token.connections, connectionNames)}</p>}
        <p className="muted">{translate('accessTokens.lastUsed')}: {token.lastUsedAt ? fmtDateTimeWithSeconds(token.lastUsedAt) : translate('accessTokens.neverUsed')}</p>
        <p className="muted">{translate('accessTokens.expiresAt')}: {token.expiresAt ? fmtDateTimeWithSeconds(token.expiresAt) : translate('accessTokens.noExpiry')}</p>
      </div>
      <div className="access-token-controls">
        <span className={`status-badge ${statusClasses[token.status]}`}>{translate(statusLabels[token.status])}</span>
        <details ref={actions} className="access-token-actions">
          <summary aria-label={translate('accessTokens.actionsFor', { value0: token.name })}><MoreHorizontal size={18} aria-hidden="true" /></summary>
          <div className="popover menu access-token-menu">
            <button type="button" className="menu-item" disabled={busy} onClick={() => selectAction(onEdit)}>{translate('common.edit')}</button>
            <button type="button" className="menu-item" disabled={busy} onClick={() => selectAction(onRegenerate)}>{translate('accessTokens.regenerate')}</button>
            <button type="button" className="menu-item" disabled={busy} onClick={() => selectAction(onToggle)}>{translate(token.status === 'disabled' ? 'accessTokens.enable' : 'accessTokens.disable')}</button>
            <button type="button" className="menu-item danger" disabled={busy} onClick={() => selectAction(onDelete)}>{translate('common.delete')}</button>
          </div>
        </details>
      </div>
    </article>
  )
}
