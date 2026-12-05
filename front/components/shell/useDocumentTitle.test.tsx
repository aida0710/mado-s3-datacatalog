import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Link, MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setLocale } from '../../i18n/locale'
import { connectionFixture } from '../../tests/connectionFixture'
import { useDocumentTitle } from './useDocumentTitle'

function TitledPage() {
  useDocumentTitle()
  return (
    <>
      <Link to="/storage/c1/audio-datasets/samples/">samples</Link>
      <Link to="/settings/connections">Connections</Link>
    </>
  )
}

let connectionName = 'Research storage'

beforeEach(() => {
  connectionName = 'Research storage'
  vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(
    JSON.stringify([{ ...connectionFixture('c1'), name: connectionName }]), { status: 200, headers: { 'Content-Type': 'application/json' } },
  ))
})
afterEach(() => vi.restoreAllMocks())

describe('useDocumentTitle', () => {
  it('画面を移ると、タブの名前を移った先の名前に付け直す', async () => {
    render(<MemoryRouter initialEntries={['/settings/connections']}><TitledPage /></MemoryRouter>)
    expect(document.title).toBe('Connections — Settings | mado S3 Data Catalog')

    fireEvent.click(screen.getByRole('link', { name: 'samples' }))
    expect(document.title).toBe('samples — audio-datasets | mado S3 Data Catalog')
    // 接続の名前は一覧を読み終えてから足す。
    await waitFor(() => expect(document.title).toBe('samples — audio-datasets — Research storage | mado S3 Data Catalog'))
  })

  it('接続を含まない画面を通って戻ると一覧を読み直し、変えた接続の名前にする', async () => {
    render(<MemoryRouter initialEntries={['/storage/c1/audio-datasets/samples/']}><TitledPage /></MemoryRouter>)
    await waitFor(() => expect(document.title).toBe('samples — audio-datasets — Research storage | mado S3 Data Catalog'))

    connectionName = 'Renamed storage'
    fireEvent.click(screen.getByRole('link', { name: 'Connections' }))
    fireEvent.click(screen.getByRole('link', { name: 'samples' }))
    await waitFor(() => expect(document.title).toBe('samples — audio-datasets — Renamed storage | mado S3 Data Catalog'))
  })

  it('表示言語を替えると、同じ画面のままタブの名前を替える', () => {
    render(<MemoryRouter initialEntries={['/unknown']}><TitledPage /></MemoryRouter>)
    expect(document.title).toBe('ページが見つかりません | mado S3 Data Catalog')

    act(() => setLocale('en'))
    expect(document.title).toBe('Page not found | mado S3 Data Catalog')
  })
})
