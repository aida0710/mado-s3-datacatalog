import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { api } from '../lib/api/client'
import type { Connection } from '../lib/api/types'
import ConnectionEditorPage from './ConnectionEditorPage'

/** 一覧の代わり。戻ってきたときに受け取った知らせを見せる。 */
function ConnectionsListStub() {
  return <p>list {JSON.stringify(useLocation().state)}</p>
}

function renderEditor() {
  vi.spyOn(api, 'listConnectionAccessUsers').mockResolvedValue({ users: [] })
  const router = createMemoryRouter([
    { path: '/settings/connections', element: <ConnectionsListStub /> },
    { path: '/settings/connections/new', element: <ConnectionEditorPage /> },
  ], { initialEntries: ['/settings/connections', '/settings/connections/new'], initialIndex: 1 })
  render(<RouterProvider router={router} />)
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
})
