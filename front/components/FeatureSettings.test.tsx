import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { api } from '../lib/api/client'
import { FeatureSettings } from './FeatureSettings'
import { SignedInAs } from '../tests/SignedInAs'

afterEach(() => vi.restoreAllMocks())

describe('FeatureSettings', () => {
  it('設定が無ければ有効として出す', async () => {
    vi.spyOn(api, 'settings').mockResolvedValue({})
    render(<SignedInAs role="admin"><FeatureSettings /></SignedInAs>)
    expect(await screen.findByRole('checkbox', { name: 'タグを表示する' })).toBeChecked()
  })

  it("'false' の設定を反映する", async () => {
    vi.spyOn(api, 'settings').mockResolvedValue({ tags_enabled: 'false' })
    render(<SignedInAs role="admin"><FeatureSettings /></SignedInAs>)
    await waitFor(() =>
      expect(screen.getByRole('checkbox', { name: 'タグを表示する' })).not.toBeChecked())
  })

  it('トグルすると該当キーだけを保存する', async () => {
    vi.spyOn(api, 'settings').mockResolvedValue({})
    const put = vi.spyOn(api, 'putSetting').mockResolvedValue(undefined)
    render(<SignedInAs role="admin"><FeatureSettings /></SignedInAs>)

    await userEvent.click(await screen.findByRole('checkbox', { name: 'タグを表示する' }))
    expect(put).toHaveBeenCalledExactlyOnceWith('tags_enabled', 'false')
  })

  it('保存に失敗したらトグルを戻してエラーを出す', async () => {
    vi.spyOn(api, 'settings').mockResolvedValue({})
    vi.spyOn(api, 'putSetting').mockRejectedValue(new Error('boom'))
    render(<SignedInAs role="admin"><FeatureSettings /></SignedInAs>)

    const box = await screen.findByRole('checkbox', { name: 'タグを表示する' })
    await userEvent.click(box)
    await waitFor(() => expect(screen.getByText('boom')).toBeInTheDocument())
    expect(box).toBeChecked()
  })

  it('設定を変えられないユーザーには、今の値を見せてトグルを押せなくする', async () => {
    vi.spyOn(api, 'settings').mockResolvedValue({})
    const put = vi.spyOn(api, 'putSetting')
    render(<SignedInAs role="curator"><FeatureSettings /></SignedInAs>)

    const box = await screen.findByRole('checkbox', { name: 'タグを表示する' })
    await waitFor(() => expect(box).toBeChecked())
    expect(box).toBeDisabled()
    expect(screen.getByText('表示のみです。変更には「Settings: 管理」の権限が必要です。')).toBeInTheDocument()
    await userEvent.click(box)
    expect(put).not.toHaveBeenCalled()
  })
})
