import { CONNECTION_SETTINGS_FIXTURE, PRICING_FIXTURE } from '../lib/api/fixtures'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ConnectionForm } from './ConnectionForm'
import { ALL_CAPABILITIES_ON } from '../lib/api/types'
import type { Connection, ConnectionAccessUser } from '../lib/api/types'
import { api } from '../lib/api/client'

const user = (id: string, displayName: string, username: string): ConnectionAccessUser => ({
  id, displayName, username, email: `${username}@example.com`, status: 'active',
})
const sato = user('11111111-1111-4111-8111-111111111111', '佐藤 美咲', 'sato.misaki')
const tanaka = user('22222222-2222-4222-8222-222222222222', '田中 翔', 'tanaka.sho')
const yamada = user('33333333-3333-4333-8333-333333333333', '山田 悠斗', 'yamada.yuto')
const ito = { ...user('44444444-4444-4444-8444-444444444444', '伊藤 結衣', 'ito.yui'), status: 'disabled' as const }

const connection: Connection = {
  id: 'c1', name: 'primary', endpoint: 'https://s3.example.com/', region: 'auto',
  accessKeyIdMasked: 'AKIA…2345', forcePathStyle: true, listObjectsVersion: 'v2',
  capabilities: ALL_CAPABILITIES_ON,
  ...CONNECTION_SETTINGS_FIXTURE,
  scanEnabled: true,
  listCacheTtlSec: 86400,
  pricing: PRICING_FIXTURE,
  createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z', isDefault: false,
  visibility: { mode: 'whitelist', allowedUsers: [sato, tanaka] },
}

afterEach(() => vi.restoreAllMocks())

/** ホワイトリストの接続を開き、ユーザーの欄が出るまで待つ。 */
async function renderAllowlist(onSubmit = vi.fn().mockResolvedValue(undefined)) {
  vi.spyOn(api, 'listConnectionAccessUsers').mockResolvedValue({ users: [ito, sato, tanaka, yamada] })
  render(<ConnectionForm mode={{ kind: 'edit', current: connection, onSubmit }} onClose={() => {}} />)
  await screen.findByRole('group', { name: 'ユーザーの一覧' })
  return onSubmit
}

const chipNames = () => within(screen.getByRole('group', { name: '選択中のユーザー' }))
  .getAllByRole('button').map(chip => chip.textContent)

describe('ConnectionForm のホワイトリストのユーザーの欄', () => {
  it('選んだ人数と札を上に出し、一覧には全員を並べて人数を添える', async () => {
    await renderAllowlist()

    expect(screen.getByText('2人を選択中')).toBeInTheDocument()
    expect(chipNames()).toEqual(['佐藤 美咲', '田中 翔'])
    const list = screen.getByRole('group', { name: 'ユーザーの一覧' })
    expect(within(list).getAllByRole('checkbox').map(box => box.getAttribute('aria-label')))
      .toEqual(['伊藤 結衣を許可', '佐藤 美咲を許可', '田中 翔を許可', '山田 悠斗を許可'])
    expect(within(list).getByText('伊藤 結衣（無効）')).toBeInTheDocument()
    expect(screen.getByText('全4人')).toBeInTheDocument()
  })

  it('検索で絞り込んでも、選んだ人は一覧から隠さず、並びも変えない', async () => {
    await renderAllowlist()

    await userEvent.type(screen.getByRole('searchbox', { name: 'ユーザーを検索' }), 'yamada')

    const list = screen.getByRole('group', { name: 'ユーザーの一覧' })
    expect(within(list).getAllByRole('checkbox').map(box => box.getAttribute('aria-label')))
      .toEqual(['佐藤 美咲を許可', '田中 翔を許可', '山田 悠斗を許可'])
  })

  it('だれにも合わない検索では、該当がないと出す', async () => {
    await renderAllowlist()
    await userEvent.click(screen.getByRole('button', { name: '選択をすべて外す' }))

    await userEvent.type(screen.getByRole('searchbox', { name: 'ユーザーを検索' }), 'nobody')

    expect(screen.getByText('該当するユーザーはいません。')).toBeInTheDocument()
  })

  it('検索欄で Enter を押しても、フォームを保存しない', async () => {
    const onSubmit = await renderAllowlist()

    await userEvent.type(screen.getByRole('searchbox', { name: 'ユーザーを検索' }), '田{Enter}')

    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('一覧のチェックで選んだ人を、札から外せる。キーボードで外すとフォーカスは次の札へ移る', async () => {
    const onSubmit = await renderAllowlist()

    await userEvent.click(screen.getByRole('checkbox', { name: '山田 悠斗を許可' }))
    expect(chipNames()).toEqual(['佐藤 美咲', '田中 翔', '山田 悠斗'])
    screen.getByRole('button', { name: '佐藤 美咲を外す' }).focus()
    await userEvent.keyboard('{Enter}')

    expect(chipNames()).toEqual(['田中 翔', '山田 悠斗'])
    expect(screen.getByRole('button', { name: '田中 翔を外す' })).toHaveFocus()
    expect(screen.getByRole('checkbox', { name: '佐藤 美咲を許可' })).not.toBeChecked()
    await userEvent.click(screen.getByRole('button', { name: '保存' }))
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({
      visibility: { mode: 'whitelist', allowedUserIds: [tanaka.id, yamada.id] },
    })))
  })

  it('選択をすべて外すと札が消え、キーボードで押したときは検索欄へ移る', async () => {
    await renderAllowlist()

    screen.getByRole('button', { name: '選択をすべて外す' }).focus()
    await userEvent.keyboard('{Enter}')

    expect(screen.getByText('0人を選択中')).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: '選択中のユーザー' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '選択をすべて外す' })).not.toBeInTheDocument()
    expect(screen.getByRole('searchbox', { name: 'ユーザーを検索' })).toHaveFocus()
    expect(screen.getByText('誰も選択しない場合、接続管理者だけが利用できます。')).toBeInTheDocument()
  })
})
