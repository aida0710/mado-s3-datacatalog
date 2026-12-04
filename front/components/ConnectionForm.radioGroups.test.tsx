import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ConnectionForm } from './ConnectionForm'
import { api } from '../lib/api/client'

afterEach(() => vi.restoreAllMocks())

describe('ConnectionForm のラジオの組', () => {
  it('同じ画面に 2 つのフォームがあっても、片方の選択がもう片方の選択を外さない', async () => {
    vi.spyOn(api, 'listConnectionAccessUsers').mockResolvedValue({ users: [] })
    render(
      <>
        <div data-testid="first"><ConnectionForm mode={{ kind: 'create', onSubmit: vi.fn() }} onClose={() => {}} /></div>
        <div data-testid="second"><ConnectionForm mode={{ kind: 'create', onSubmit: vi.fn() }} onClose={() => {}} /></div>
      </>,
    )
    const first = within(screen.getByTestId('first'))
    const second = within(screen.getByTestId('second'))

    await userEvent.click(first.getByRole('radio', { name: 'ホワイトリスト' }))
    await userEvent.click(first.getByRole('radio', { name: 'ListObjects v1' }))

    expect(first.getByRole('radio', { name: 'ホワイトリスト' })).toBeChecked()
    expect(second.getByRole('radio', { name: '全員に表示' })).toBeChecked()
    expect(second.getByRole('radio', { name: 'ListObjects v2' })).toBeChecked()
  })
})
