import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { PreviewDisabledNotice } from './PreviewDisabledNotice'
import { AuthContext } from '../lib/auth-context'
import { AUTH_FIXTURE } from '../lib/auth-fixture'

function renderNotice({ canManageConnections }: { canManageConnections: boolean }) {
  const auth = canManageConnections ? AUTH_FIXTURE : { ...AUTH_FIXTURE, user: { ...AUTH_FIXTURE.user!, permissions: [] } }
  return render(
    <AuthContext.Provider value={auth}>
      <PreviewDisabledNotice capability="preview" />
    </AuthContext.Provider>,
  )
}

describe('PreviewDisabledNotice', () => {
  it('接続を管理できる人には、変えられる場所まで書く', () => {
    renderNotice({ canManageConnections: true })
    expect(screen.getByText('この接続ではファイルのプレビューが無効です。Settings → Connectionsで変更できます。')).toBeInTheDocument()
  })

  // 変えられない人に設定の場所を書いても、開いた先で何もできない。
  it('接続を管理できない人には、無効なことだけを書く', () => {
    renderNotice({ canManageConnections: false })
    expect(screen.getByText('この接続ではファイルのプレビューが無効です。')).toBeInTheDocument()
  })
})
