import { CONNECTION_SETTINGS_FIXTURE, PRICING_FIXTURE } from '../lib/api/fixtures'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { Breadcrumb } from './Breadcrumb'
import { ConnectionContext } from '../lib/connectionContext'
import type { Connection } from '../lib/api/types'
import { ALL_CAPABILITIES_ON } from '../lib/api/types'

const connection: Connection = {
  id: 'c1',
  name: 'lab-storage',
  endpoint: 'https://example.com',
  region: 'auto',
  accessKeyIdMasked: '****',
  forcePathStyle: true,
  listObjectsVersion: 'v2',
  capabilities: ALL_CAPABILITIES_ON,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  isDefault: false,
  visibility: { mode: 'public', allowedUsers: [] },
  ...CONNECTION_SETTINGS_FIXTURE,
  scanEnabled: true,
  listCacheTtlSec: 86400,
  pricing: PRICING_FIXTURE,
}

function renderBreadcrumb(prefix: string) {
  return render(
    <MemoryRouter>
      <ConnectionContext.Provider value={connection}>
        <Breadcrumb connectionId="c1" bucket="example-bucket" prefix={prefix} />
      </ConnectionContext.Provider>
    </MemoryRouter>,
  )
}

const COPY = 'このディレクトリのURLをコピー'

describe('Breadcrumb - 現在地コピーメニュー', () => {
  it('深い階層では prefix 末尾スラッシュ込みの s3:// と Web URL を出す', async () => {
    const user = userEvent.setup()
    renderBreadcrumb('corpus-d/restore/')
    await user.click(screen.getByRole('button', { name: COPY }))

    const s3Item = screen.getByRole('menuitem', { name: /S3 URLをコピー/ })
    expect(s3Item).toHaveAttribute('title', 's3://example-bucket/corpus-d/restore/')

    const webItem = screen.getByRole('menuitem', { name: /Web URLをコピー/ })
    expect(webItem).toHaveAttribute(
      'title',
      `${window.location.origin}/storage/c1/example-bucket/corpus-d/restore/`,
    )
  })

  it('バケット直下 (prefix 空) では s3://<bucket>/ を出す (最浅条件)', async () => {
    const user = userEvent.setup()
    renderBreadcrumb('')
    await user.click(screen.getByRole('button', { name: COPY }))

    expect(screen.getByRole('menuitem', { name: /S3 URLをコピー/ }))
      .toHaveAttribute('title', 's3://example-bucket/')
    expect(screen.getByRole('menuitem', { name: /Web URLをコピー/ }))
      .toHaveAttribute('title', `${window.location.origin}/storage/c1/example-bucket/`)
  })

  // URL はパーセント符号にしてあるので、行のメニューと同じく、見せる値だけ日本語の名前に戻す。
  it('日本語のディレクトリでは、Web URL を日本語の名前のまま見せる', async () => {
    const user = userEvent.setup()
    renderBreadcrumb('収録/')
    await user.click(screen.getByRole('button', { name: COPY }))

    expect(screen.getByRole('menuitem', { name: /Web URLをコピー/ }))
      .toHaveAttribute('title', `${window.location.origin}/storage/c1/example-bucket/収録/`)
  })
})
