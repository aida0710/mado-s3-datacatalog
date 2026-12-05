import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { TagForm } from './TagForm'

function renderTagForm() {
  const onSubmit = vi.fn(async () => {})
  render(
    <TagForm
      title="タグを追加"
      initialValue={{ name: '', color: '#3182ce' }}
      otherTagNames={['example-tag']}
      onSubmit={onSubmit}
      onCancel={() => {}}
    />,
  )
  return { onSubmit }
}

describe('TagForm', () => {
  it('既にある名前で保存すると、送らずに誤りを出す', async () => {
    const { onSubmit } = renderTagForm()
    await userEvent.type(screen.getByLabelText('名前'), 'example-tag')
    await userEvent.click(screen.getByRole('button', { name: '保存' }))
    expect(screen.getByText('「example-tag」という名前のタグは既にあります。')).toBeInTheDocument()
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('誤りのあと名前を直すと、誤りを消す', async () => {
    renderTagForm()
    const name = screen.getByLabelText('名前')
    await userEvent.type(name, 'example-tag')
    await userEvent.click(screen.getByRole('button', { name: '保存' }))
    await userEvent.type(name, '-2')
    expect(screen.queryByText(/既にあります/)).toBeNull()
  })

  it('誤りのあと色の候補を押しても、誤りを消す', async () => {
    renderTagForm()
    await userEvent.click(screen.getByRole('button', { name: '保存' }))
    expect(screen.getByText('名前を入力してください')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: '色#d1495bを使う' }))
    expect(screen.queryByText('名前を入力してください')).toBeNull()
  })
})
