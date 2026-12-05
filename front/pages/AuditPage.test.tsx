import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fmtDateTime, fmtDateTimeWithSeconds } from '../lib/format'
import { connectionFixture } from '../tests/connectionFixture'
import AuditPage from './AuditPage'

afterEach(() => vi.restoreAllMocks())

type AuditEventFixture = { id: string; action: string; resource_type: string | null; resource_id: string | null; details: Record<string, unknown> | null }

function auditEvent(event: AuditEventFixture) {
  return {
    occurred_at: '2026-12-04T10:00:00Z', request_id: null, actor_type: 'user', actor_user_id: null,
    actor_service_account_id: null, actor_label: 'Admin', outcome: 'success', ip_address: null, user_agent: null, ...event,
  }
}

const tokenUpdate = auditEvent({
  id: '3', action: 'access_token.update', resource_type: 'access_token', resource_id: 'b8c1f1d2-0000-4000-8000-000000000003',
  details: {
    target: { displayName: 'Capacity export' },
    changes: [
      { field: 'permissions', label: '許可する操作', before: ['capacity:read'], after: ['capacity:read', 'tags:read'] },
      { field: 'status', label: '状態', before: 'active', after: 'disabled' },
    ],
  },
})
const tokenConnectionsUpdate = auditEvent({
  id: '4', action: 'access_token.update', resource_type: 'access_token', resource_id: 'b8c1f1d2-0000-4000-8000-000000000004',
  details: {
    target: { displayName: 'Capacity export' },
    changes: [{ field: 'connections', label: '許可する接続', before: ['research'], after: ['research', 'removed-id'] }],
  },
})
const settingUpdate = auditEvent({
  id: '2', action: 'setting.update', resource_type: 'setting', resource_id: 'tags_enabled',
  details: { method: 'PUT', status: 200, state: 'completed', target: { displayName: 'Tags' },
    changes: [{ field: 'tags_enabled', label: 'Tags', before: 'true', after: 'false' }] },
})
const connectionCreate = auditEvent({
  id: '1', action: 'connection.create', resource_type: 'connection', resource_id: null,
  details: { method: 'POST', status: 200, state: 'completed' },
})

function jsonResponse(body: unknown) {
  return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } })
}

const connections = [{ ...connectionFixture('research'), name: 'Research storage' }]

function mockAuditApi(events: unknown[]) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async url =>
    String(url).endsWith('/connections') ? jsonResponse(connections) : jsonResponse({ events, nextCursor: null }))
}

function requestedQuery(fetchMock: ReturnType<typeof mockAuditApi>, call: number) {
  return new URL(String(fetchMock.mock.calls[call]?.[0]), 'http://localhost').searchParams
}

// 権限の列のような広い画面の列を出すかどうか。テストの matchMedia は既定でどのクエリにも一致する（= 狭い画面）。
function setScreenWidth(width: 'wide' | 'narrow') {
  vi.spyOn(window, 'matchMedia').mockImplementation(query => ({
    matches: width === 'narrow', media: query, onchange: null,
    addListener: () => {}, removeListener: () => {},
    addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false,
  }))
}

describe('AuditPage', () => {
  it('時刻はほかの画面と同じく年月日と時分で出し、秒まではマウスを乗せると見られる', async () => {
    mockAuditApi([{ ...connectionCreate, occurred_at: '2026-12-04T10:00:07Z' }])
    render(<AuditPage />)

    const time = await screen.findByText(fmtDateTime('2026-12-04T10:00:07Z'), { selector: 'time' })
    expect(time).toHaveAttribute('title', fmtDateTimeWithSeconds('2026-12-04T10:00:07Z'))
  })

  it('操作者・操作の種類・対象・期間で絞り込み、終了日はその日の終わりまで含める', async () => {
    const fetchMock = mockAuditApi([])
    render(<AuditPage />)
    const filters = await screen.findByRole('search', { name: '監査ログの絞り込み' })
    await userEvent.type(within(filters).getByLabelText('操作者'), 'access_viewer')
    await userEvent.selectOptions(within(filters).getByLabelText('操作の種類'), 'Access Tokens')
    await userEvent.type(within(filters).getByLabelText('対象'), 'Capacity')
    await userEvent.type(within(filters).getByLabelText('開始日'), '2026-12-04')
    await userEvent.type(within(filters).getByLabelText('終了日'), '2026-12-04')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    await userEvent.click(within(filters).getByRole('button', { name: '絞り込む' }))

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2))
    const query = requestedQuery(fetchMock, 1)
    expect(query.get('actor')).toBe('access_viewer')
    expect(query.get('category')).toBe('accessTokens')
    expect(query.get('target')).toBe('Capacity')
    expect(query.get('from')).toBe(new Date(2026, 11, 4).toISOString())
    expect(query.get('to')).toBe(new Date(2026, 11, 5).toISOString())
    expect(await screen.findByText('条件に合う記録はありません。')).toBeInTheDocument()

    await userEvent.click(within(filters).getByRole('button', { name: '条件をクリア' }))
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3))
    expect([...requestedQuery(fetchMock, 2).keys()]).toEqual(['limit'])
  })

  it('さらに表示は、同じ絞り込みのまま続きを読んで下に足す', async () => {
    setScreenWidth('wide')
    const fetchMock = vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify({ events: [tokenUpdate], nextCursor: 'next-page' }), { status: 200, headers: { 'Content-Type': 'application/json' } }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ events: [tokenUpdate], nextCursor: 'next-page' }), { status: 200, headers: { 'Content-Type': 'application/json' } }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ events: [settingUpdate], nextCursor: null }), { status: 200, headers: { 'Content-Type': 'application/json' } }))
    render(<AuditPage />)
    const filters = await screen.findByRole('search', { name: '監査ログの絞り込み' })
    await userEvent.selectOptions(within(filters).getByLabelText('操作の種類'), 'Access Tokens')
    await userEvent.click(within(filters).getByRole('button', { name: '絞り込む' }))
    await userEvent.click(await screen.findByRole('button', { name: 'さらに表示' }))

    expect(await screen.findByText('設定を変更')).toBeInTheDocument()
    expect(screen.getByText('アクセストークンを変更')).toBeInTheDocument()
    const query = new URL(String(fetchMock.mock.calls[2]?.[0]), 'http://localhost').searchParams
    expect(query.get('cursor')).toBe('next-page')
    expect(query.get('category')).toBe('accessTokens')
    expect(screen.queryByRole('button', { name: 'さらに表示' })).not.toBeInTheDocument()
  })

  it('結果の列は出さず、成功した変更だけを出していると書く', async () => {
    setScreenWidth('wide')
    mockAuditApi([tokenUpdate])
    render(<AuditPage />)
    expect(await screen.findByText('Capacity export')).toBeInTheDocument()
    expect(screen.queryByRole('columnheader', { name: '結果' })).not.toBeInTheDocument()
    expect(screen.queryByText('OK')).not.toBeInTheDocument()
    expect(screen.getByText('成功した変更だけを記録して表示しています。ログイン、閲覧、断られた操作は含みません。')).toBeInTheDocument()
  })

  it('トークンの変更は、権限を機能ごとにまとめ、状態と一緒に画面と同じ表記で前と後に並べる', async () => {
    setScreenWidth('wide')
    mockAuditApi([tokenUpdate])
    render(<AuditPage />)
    await userEvent.click(await screen.findByText('アクセストークンを変更'))
    const details = screen.getByText('許可する操作').closest('dl')!
    expect(within(details).getByText('Capacity: 読み取り')).toBeInTheDocument()
    expect(within(details).getByText('Tags: 読み取り / Capacity: 読み取り')).toBeInTheDocument()
    expect(within(details).getByText('有効')).toBeInTheDocument()
    expect(within(details).getByText('無効')).toBeInTheDocument()
  })

  it('許可する接続の変更は、詳細を開いたときに今の接続の一覧を読み、名前で並べる', async () => {
    setScreenWidth('wide')
    const fetchMock = mockAuditApi([tokenConnectionsUpdate])
    render(<AuditPage />)
    await userEvent.click(await screen.findByText('アクセストークンを変更'))
    const details = screen.getByText('許可する接続').closest('dl')!
    expect(await within(details).findByText('Research storage, removed-id（見つかりません）')).toBeInTheDocument()
    expect(fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/connections'))).toHaveLength(1)
  })

  it('接続の変更が無い記録だけなら、接続の一覧は読まない', async () => {
    setScreenWidth('wide')
    const fetchMock = mockAuditApi([tokenUpdate])
    render(<AuditPage />)
    await userEvent.click(await screen.findByText('アクセストークンを変更'))
    expect(fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/connections'))).toHaveLength(0)
  })

  it('記録の状態（method・status など）は詳細に並べず、名前の無い記録は詳細が無いと出す', async () => {
    setScreenWidth('wide')
    mockAuditApi([settingUpdate, connectionCreate])
    render(<AuditPage />)
    await userEvent.click(await screen.findByText('設定を変更'))
    expect(screen.getAllByText('Tags').length).toBeGreaterThan(0)
    expect(screen.queryByText('PUT')).not.toBeInTheDocument()
    await userEvent.click(screen.getByText('接続を追加'))
    expect(screen.queryByText('POST')).not.toBeInTheDocument()
    expect(screen.getByText('詳細はありません。')).toBeInTheDocument()
  })

  it('狭い画面では操作の下に対象の名前を出す', async () => {
    setScreenWidth('narrow')
    mockAuditApi([tokenUpdate, settingUpdate])
    render(<AuditPage />)
    const row = (await screen.findByText('アクセストークンを変更')).closest('tr')!
    expect(within(row).getByText('Capacity export')).toHaveClass('audit-action__target')
    expect(within(row).getAllByRole('cell')).toHaveLength(3)
  })
})
