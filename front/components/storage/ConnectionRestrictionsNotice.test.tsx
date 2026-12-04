import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it } from 'vitest'
import { ConnectionRestrictionsNotice } from './ConnectionRestrictionsNotice'
import type { Capabilities } from '../../lib/api/types'
import { AuthContext } from '../../lib/auth-context'
import { AUTH_FIXTURE } from '../../lib/auth-fixture'
import { ConnectionContext } from '../../lib/connectionContext'
import { setLocale } from '../../i18n/locale'
import { connectionWithCapabilities } from '../../tests/connectionWithCapabilities'

afterEach(() => setLocale('ja'))

function renderNotice(capabilities: Partial<Capabilities>, { canManageConnections = false } = {}) {
  const auth = canManageConnections ? AUTH_FIXTURE : { ...AUTH_FIXTURE, user: { ...AUTH_FIXTURE.user!, permissions: [] } }
  return render(
    <AuthContext.Provider value={auth}>
      <MemoryRouter>
        <ConnectionContext.Provider value={connectionWithCapabilities('c1', capabilities)}>
          <ConnectionRestrictionsNotice connectionId="c1" />
        </ConnectionContext.Provider>
      </MemoryRouter>
    </AuthContext.Provider>,
  )
}

describe('ConnectionRestrictionsNotice', () => {
  it('止められている操作が無ければ、何も出さない', () => {
    const { container } = renderNotice({})
    expect(container).toBeEmptyDOMElement()
  })

  it('止められている操作をまとめて 1 つの文にする', () => {
    renderNotice({ preview: false, download: false })
    expect(screen.getByText('この接続ではファイルのプレビュー、ダウンロードが無効です。')).toBeInTheDocument()
  })

  it('英語の画面でも、操作を並べて 1 つの文にする', () => {
    setLocale('en')
    renderNotice({ preview: false, download: false, archive: false })
    expect(screen.getByText('This connection does not allow file previews, downloads, and opening archives.')).toBeInTheDocument()
  })

  it('接続を管理できる人にだけ、接続設定へのリンクを添える', () => {
    const { unmount } = renderNotice({ download: false })
    expect(screen.queryByRole('link', { name: '接続設定を開く' })).toBeNull()
    unmount()

    renderNotice({ download: false }, { canManageConnections: true })
    expect(screen.getByRole('link', { name: '接続設定を開く' })).toHaveAttribute('href', '/settings/connections/c1')
  })
})
