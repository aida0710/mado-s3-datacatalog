import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fmtDateTime } from '../lib/format'
import { ReadmeSearchPanel } from './ReadmeSearchPanel'

vi.mock('../lib/api/client', () => ({
  api: { readmesSearch: vi.fn() },
}))

import { api } from '../lib/api/client'

const searchMock = api.readmesSearch as ReturnType<typeof vi.fn>

afterEach(() => {
  vi.clearAllMocks()
})

function renderPanel() {
  return render(
    <MemoryRouter>
      <ReadmeSearchPanel connectionId="c" />
    </MemoryRouter>,
  )
}

describe('ReadmeSearchPanel', () => {
  it('欄の名前「READMEを検索」を、入力したあとも欄の中に出し続ける', async () => {
    renderPanel()
    const input = screen.getByRole('searchbox', { name: 'READMEを検索' })
    await userEvent.setup().type(input, 'audio')
    expect(screen.getByText('READMEを検索')).toBeVisible()
  })

  // 決まりを placeholder に書くと、打ち始めたとたんに消え、狭い画面では途中で切れる。
  it('2 文字以上で検索することを欄の下に書き、1 文字では検索しない', async () => {
    renderPanel()
    const input = screen.getByRole('searchbox', { name: 'READMEを検索' })
    expect(input).toHaveAccessibleDescription('この接続のREADMEの本文を、2文字以上の語句で探します。')
    await userEvent.setup().type(input, 'a')
    expect(screen.getByText('この接続のREADMEの本文を、2文字以上の語句で探します。')).toBeVisible()
    expect(searchMock).not.toHaveBeenCalled()
  })

  it('ヒットには一致した行の抜粋を出し、一致した語に印を付ける', async () => {
    searchMock.mockResolvedValue({
      hits: [{
        bucket: 'example-bucket', prefix: '', editor: 'tanaka', edited_at: '2026-09-29T01:00:00Z', size_bytes: 60,
        snippet: { text: 'import soundfile as sf', match_start: 7, match_length: 9 },
      }],
    })
    renderPanel()
    await userEvent.setup().type(screen.getByRole('searchbox', { name: 'READMEを検索' }), 'soundfile')

    const mark = await screen.findByText('soundfile', { selector: 'mark' })
    expect(mark.closest('p')).toHaveTextContent('import soundfile as sf')
    // バケット直下は (root) ではなく日本語で出す。
    expect(screen.getByRole('link', { name: /example-bucket\/\(バケット直下\)/ })).toHaveAttribute('href', '/storage/c/example-bucket/')
  })

  it('最終編集の日時は、README の欄と同じ書式 (年月日と時刻) で出す', async () => {
    searchMock.mockResolvedValue({
      hits: [{
        bucket: 'example-bucket', prefix: 'a/', editor: 'tanaka', edited_at: '2026-09-29T01:00:00Z', size_bytes: 60,
        snippet: { text: 'audio', match_start: 0, match_length: 5 },
      }],
    })
    renderPanel()
    await userEvent.setup().type(screen.getByRole('searchbox', { name: 'READMEを検索' }), 'audio')

    const editedAt = await screen.findByText(fmtDateTime('2026-09-29T01:00:00Z'), { selector: 'time' })
    expect(editedAt).toHaveAttribute('dateTime', '2026-09-29T01:00:00Z')
  })

  it('ヒットが無ければ、探した語を添えて無いと出す', async () => {
    searchMock.mockResolvedValue({ hits: [] })
    renderPanel()
    await userEvent.setup().type(screen.getByRole('searchbox', { name: 'READMEを検索' }), 'nothing')
    expect(await screen.findByText('「nothing」を含むREADMEはありません。')).toBeInTheDocument()
  })
})
