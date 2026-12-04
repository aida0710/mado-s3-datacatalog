import { act, fireEvent, render, screen } from '@testing-library/react'
import { Link, MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { setLocale } from '../../i18n/locale'
import { useDocumentTitle } from './useDocumentTitle'

function TitledPage() {
  useDocumentTitle()
  return <Link to="/storage/c1/audio-datasets/samples/">samples</Link>
}

describe('useDocumentTitle', () => {
  it('画面を移ると、タブの名前を移った先の名前に付け直す', () => {
    render(<MemoryRouter initialEntries={['/settings/connections']}><TitledPage /></MemoryRouter>)
    expect(document.title).toBe('Connections — Settings | mado S3 Data Catalog')

    fireEvent.click(screen.getByRole('link', { name: 'samples' }))
    expect(document.title).toBe('samples — audio-datasets | mado S3 Data Catalog')
  })

  it('表示言語を替えると、同じ画面のままタブの名前を替える', () => {
    render(<MemoryRouter initialEntries={['/unknown']}><TitledPage /></MemoryRouter>)
    expect(document.title).toBe('ページが見つかりません | mado S3 Data Catalog')

    act(() => setLocale('en'))
    expect(document.title).toBe('Page not found | mado S3 Data Catalog')
  })
})
