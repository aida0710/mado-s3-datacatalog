import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { api } from '../lib/api/client'
import { STORAGE_CACHE_FIXTURE } from '../lib/api/fixtures'
import StorageIndex from './StorageIndex'
import { SignedInAs } from '../tests/SignedInAs'
import { ConnectionContext } from '../lib/connectionContext'
import { connectionFixture } from '../tests/connectionFixture'

vi.mock('../components/ConnectionSwitcher', () => ({ ConnectionSwitcher: () => null }))

afterEach(() => vi.restoreAllMocks())

function LocationSpy() {
  return <output data-testid="location">{useLocation().pathname}</output>
}

async function renderIndex(favorites: string[] = [], { creationDate = null }: { creationDate?: string | null } = {}) {
  vi.spyOn(api, 'buckets').mockResolvedValue({
    buckets: ['bucket-a', 'bucket-b', 'bucket-c'].map(name => ({ name, creationDate })),
    cache: STORAGE_CACHE_FIXTURE,
  })
  vi.spyOn(api, 'favorites').mockResolvedValue(favorites)
  vi.spyOn(api, 'tags').mockResolvedValue([])
  vi.spyOn(api, 'tagAssignments').mockResolvedValue({})
  vi.spyOn(api, 'settings').mockResolvedValue({})
  render(
    <MemoryRouter initialEntries={['/storage/c1/']}>
      <SignedInAs role="curator">
        <ConnectionContext.Provider value={connectionFixture('c1')}><StorageIndex connectionId="c1" /></ConnectionContext.Provider>
        <LocationSpy />
      </SignedInAs>
    </MemoryRouter>,
  )
  await screen.findByRole('link', { name: 'bucket-a' })
}

function rowOf(bucketName: string): HTMLElement {
  return screen.getByRole('link', { name: bucketName }).closest('tr')!
}

describe('バケット一覧のキーボード操作', () => {
  it('表ごとに Tab で止まるのは今の行と、その行の使用中のピンと「⋯」だけ (名前のリンクは止めない)', async () => {
    await renderIndex()
    expect(rowOf('bucket-a')).toHaveAttribute('tabindex', '0')
    expect(rowOf('bucket-b')).toHaveAttribute('tabindex', '-1')
    expect(screen.getByRole('button', { name: 'bucket-aをピン留め' })).toHaveAttribute('tabindex', '0')
    expect(screen.getByRole('button', { name: 'bucket-bをピン留め' })).toHaveAttribute('tabindex', '-1')
    expect(screen.getByRole('button', { name: 'bucket-aの操作' })).toHaveAttribute('tabindex', '0')
    expect(screen.getByRole('button', { name: 'bucket-bの操作' })).toHaveAttribute('tabindex', '-1')
    expect(screen.getByRole('link', { name: 'bucket-a' })).toHaveAttribute('tabindex', '-1')
  })

  it('↓ ↑ End Home で行を移り、移った行を Tab の止まり先にする (端で止まる)', async () => {
    await renderIndex()
    rowOf('bucket-a').focus()
    fireEvent.keyDown(rowOf('bucket-a'), { key: 'ArrowDown' })
    expect(rowOf('bucket-b')).toHaveFocus()
    expect(rowOf('bucket-b')).toHaveAttribute('tabindex', '0')
    expect(rowOf('bucket-a')).toHaveAttribute('tabindex', '-1')
    fireEvent.keyDown(rowOf('bucket-b'), { key: 'End' })
    expect(rowOf('bucket-c')).toHaveFocus()
    fireEvent.keyDown(rowOf('bucket-c'), { key: 'ArrowDown' })
    expect(rowOf('bucket-c')).toHaveFocus()
    fireEvent.keyDown(rowOf('bucket-c'), { key: 'Home' })
    expect(rowOf('bucket-a')).toHaveFocus()
  })

  it('行で Enter を押すと、そのバケットを開く', async () => {
    await renderIndex()
    fireEvent.keyDown(rowOf('bucket-b'), { key: 'Enter' })
    expect(screen.getByTestId('location').textContent).toBe('/storage/c1/bucket-b/')
  })

  it('使用中の表とその他の表は、それぞれ別に行を移る (表をまたがない)', async () => {
    await renderIndex(['bucket-a'])
    rowOf('bucket-a').focus()
    fireEvent.keyDown(rowOf('bucket-a'), { key: 'ArrowDown' })
    expect(rowOf('bucket-a')).toHaveFocus()
    // その他の表にも、Tab で入る行が 1 つある。
    expect(rowOf('bucket-b')).toHaveAttribute('tabindex', '0')
  })

  it('行の中のピンで押した ↓ では、行を移らない', async () => {
    await renderIndex()
    const pin = screen.getByRole('button', { name: 'bucket-aをピン留め' })
    pin.focus()
    fireEvent.keyDown(pin, { key: 'ArrowDown' })
    expect(pin).toHaveFocus()
  })

  it('ピンを押しても、そのバケットは開かない', async () => {
    vi.spyOn(api, 'addFavorite').mockResolvedValue(undefined)
    await renderIndex()
    fireEvent.click(screen.getByRole('button', { name: 'bucket-aをピン留め' }))
    expect(screen.getByTestId('location').textContent).toBe('/storage/c1/')
  })
})

describe('バケットの作成日', () => {
  it('ディレクトリの一覧と同じく、ブラウザの時間帯の年月日と時分で出す', async () => {
    await renderIndex([], { creationDate: new Date(2026, 9, 10, 8, 30).toISOString() })
    expect(within(rowOf('bucket-a')).getByText('2026-10-10 08:30')).toBeInTheDocument()
  })
})
