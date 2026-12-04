import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { api } from '../lib/api/client'
import type { Connection } from '../lib/api/types'
import ConnectionEditorPage from './ConnectionEditorPage'
import { SignedInAs } from '../tests/SignedInAs'
import { type BuiltInRole } from '../tests/authAsRole'

/** 一覧の代わり。戻ってきたときに受け取った知らせを見せる。 */
function ConnectionsListStub() {
  return <p>list {JSON.stringify(useLocation().state)}</p>
}

function renderEditor({ role = 'admin', path = '/settings/connections/new' }: { role?: BuiltInRole; path?: string } = {}) {
  vi.spyOn(api, 'listConnectionAccessUsers').mockResolvedValue({ users: [] })
  const router = createMemoryRouter([
    { path: '/settings/connections', element: <ConnectionsListStub /> },
    { path: '/settings/connections/new', element: <ConnectionEditorPage /> },
    { path: '/settings/connections/:connectionId', element: <ConnectionEditorPage /> },
  ], { initialEntries: ['/settings/connections', path], initialIndex: 1 })
  render(<SignedInAs role={role}><RouterProvider router={router} /></SignedInAs>)
  return router
}

afterEach(() => vi.restoreAllMocks())

describe('ConnectionEditorPage', () => {
  it('入力の途中でキャンセルすると、破棄してよいかを確かめる', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    const router = renderEditor()
    await userEvent.type(screen.getByRole('textbox', { name: '名前' }), 'draft')
    await userEvent.click(screen.getByRole('button', { name: 'キャンセル' }))

    expect(confirm).toHaveBeenCalledWith('保存していない変更があります。破棄してこの画面を離れますか？')
    expect(router.state.location.pathname).toBe('/settings/connections/new')

    confirm.mockReturnValue(true)
    await userEvent.click(screen.getByRole('button', { name: 'キャンセル' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/settings/connections'))
  })

  it('何も変えていなければ確かめずに戻る', async () => {
    const confirm = vi.spyOn(window, 'confirm')
    const router = renderEditor()
    await userEvent.click(screen.getByRole('button', { name: 'キャンセル' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/settings/connections'))
    expect(confirm).not.toHaveBeenCalled()
  })

  it('保存したら確かめずに一覧へ戻り、追加した接続を知らせる', async () => {
    const confirm = vi.spyOn(window, 'confirm')
    vi.spyOn(api, 'checkConnection').mockResolvedValue({ ok: true, bucketCount: 1 })
    vi.spyOn(api, 'createConnection').mockResolvedValue({ id: 'new-id', name: 'draft' } as Connection)
    renderEditor()
    await userEvent.type(screen.getByRole('textbox', { name: '名前' }), 'draft')
    await userEvent.type(screen.getByRole('textbox', { name: 'エンドポイント' }), 'https://s3.example.com')
    await userEvent.type(screen.getByRole('textbox', { name: 'アクセスキー ID' }), 'AKIAEXAMPLE12345')
    await userEvent.type(screen.getByLabelText(/^シークレットアクセスキー/), 'secret-value')
    await userEvent.click(screen.getByRole('button', { name: '保存' }))

    expect(await screen.findByText('list {"kind":"created","connectionId":"new-id","name":"draft"}')).toBeInTheDocument()
    expect(confirm).not.toHaveBeenCalled()
  })

  it('接続を管理できないユーザーが URL を直に開くと、フォームを出さずに要る権限を知らせる', async () => {
    const listConnections = vi.spyOn(api, 'listConnections').mockResolvedValue([])
    renderEditor({ role: 'curator', path: '/settings/connections/connection-1' })

    expect(screen.getByRole('status')).toHaveTextContent('この操作には「Connections: 管理」の権限が必要です。')
    expect(screen.queryByRole('textbox', { name: '名前' })).not.toBeInTheDocument()
    expect(listConnections).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('link', { name: '接続一覧へ戻る' }))
    expect(await screen.findByText(/^list/)).toBeInTheDocument()
  })
})
