import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { api } from './api/client'
import { FeatureSettings } from '../components/FeatureSettings'
import { announceTagsEnabled, useTagsEnabled } from './useFeatureEnabled'
import { SignedInAs } from '../tests/SignedInAs'

afterEach(() => vi.restoreAllMocks())

function TagsSection() {
  return useTagsEnabled() ? <p>タグの管理</p> : null
}

describe('useTagsEnabled', () => {
  it('同じ画面で「タグを表示する」を切ると、画面を移らなくてもタグの管理がすぐ消える', async () => {
    vi.spyOn(api, 'settings').mockResolvedValue({})
    vi.spyOn(api, 'putSetting').mockResolvedValue(undefined)
    render(<SignedInAs role="admin"><TagsSection /><FeatureSettings /></SignedInAs>)
    expect(await screen.findByText('タグの管理')).toBeInTheDocument()

    await userEvent.click(await screen.findByRole('checkbox', { name: 'タグを表示する' }))
    expect(screen.queryByText('タグの管理')).not.toBeInTheDocument()
  })

  it('保存に失敗して戻したら、タグの管理も出し直す', async () => {
    vi.spyOn(api, 'settings').mockResolvedValue({})
    vi.spyOn(api, 'putSetting').mockRejectedValue(new Error('boom'))
    render(<SignedInAs role="admin"><TagsSection /><FeatureSettings /></SignedInAs>)

    await userEvent.click(await screen.findByRole('checkbox', { name: 'タグを表示する' }))
    await screen.findByText('boom')
    expect(screen.getByText('タグの管理')).toBeInTheDocument()
  })

  it('設定の取得より先に切り替えを知らされたら、遅れて届いた取得の値で戻さない', async () => {
    let resolveSettings: (settings: Record<string, string>) => void = () => {}
    vi.spyOn(api, 'settings').mockReturnValue(new Promise(resolve => { resolveSettings = resolve }))
    render(<TagsSection />)

    act(() => announceTagsEnabled(false))
    await act(async () => resolveSettings({ tags_enabled: 'true' }))
    await waitFor(() => expect(screen.queryByText('タグの管理')).not.toBeInTheDocument())
  })
})
