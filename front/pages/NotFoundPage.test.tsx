import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Link, MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import NotFoundPage from './NotFoundPage'

function CurrentLocation() {
  return <output aria-label="location">{useLocation().pathname}</output>
}

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/storage" element={<p>Storage content</p>} />
        <Route path="/previous" element={<Link to="/storagex">壊れたリンク</Link>} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
      <CurrentLocation />
    </MemoryRouter>,
  )
}

describe('NotFoundPage', () => {
  it('見出し (h1) と開こうとしたパスを出し、Storageのトップへのボタンを置く', () => {
    renderAt('/storagex?view=tags')

    // ページの見出しが無い画面なので、この見出しが h1 になる。
    expect(screen.getByRole('heading', { level: 1, name: 'ページが見つかりません' })).toBeInTheDocument()
    expect(screen.getByText('/storagex?view=tags')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Storageのトップへ' })).toHaveAttribute('href', '/storage')
  })

  it('Settings の中では、見出しを h2 にし、戻る先を Settings のトップにする', () => {
    renderAt('/settings/nope')

    // Settings の見出し (h1) の下に出るので、h2 にする。
    expect(screen.getByRole('heading', { level: 2, name: 'ページが見つかりません' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Settingsのトップへ' })).toHaveAttribute('href', '/settings')
    expect(screen.queryByRole('link', { name: 'Storageのトップへ' })).toBeNull()
  })

  it('URL を直に開いたときは、アプリの外へ戻ってしまうので「前の画面へ戻る」を出さない', () => {
    renderAt('/storagex')

    expect(screen.queryByRole('button', { name: '前の画面へ戻る' })).toBeNull()
  })

  it('アプリの中のリンクから来たときは「前の画面へ戻る」を出し、押すと前の画面へ戻る', async () => {
    const user = userEvent.setup()
    renderAt('/previous')
    await user.click(screen.getByRole('link', { name: '壊れたリンク' }))

    await user.click(screen.getByRole('button', { name: '前の画面へ戻る' }))

    expect(screen.getByLabelText('location')).toHaveTextContent('/previous')
  })
})
