import { useState } from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { DismissibleNotice } from './DismissibleNotice'

/** 知らせの前と後ろに止まり先を置いた画面。after を false にすると後ろの欄を出さない。 */
function NoticeBetweenControls({ after = true }: { after?: boolean }) {
  const [shown, setShown] = useState(true)
  return (
    <>
      <button type="button">前のボタン</button>
      {shown && <DismissibleNotice tone="success" onDismiss={() => setShown(false)}>保存しました。</DismissibleNotice>}
      {after && <input aria-label="後ろの欄" />}
    </>
  )
}

describe('閉じられる知らせ', () => {
  it('キーボードで閉じると、フォーカスを知らせのすぐ後ろの止まり先へ移す', async () => {
    const user = userEvent.setup()
    render(<NoticeBetweenControls />)
    await user.tab()
    await user.tab()
    expect(screen.getByRole('button', { name: '閉じる' })).toHaveFocus()
    await user.keyboard('{Enter}')
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: '後ろの欄' })).toHaveFocus()
  })

  it('マウスやタップで閉じたときは、後ろの入力欄へフォーカスを移さない', async () => {
    const user = userEvent.setup()
    render(<NoticeBetweenControls />)
    await user.click(screen.getByRole('button', { name: '閉じる' }))
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: '後ろの欄' })).not.toHaveFocus()
  })

  it('後ろに止まり先が無ければ、すぐ前の止まり先へ移す', async () => {
    const user = userEvent.setup()
    render(<NoticeBetweenControls after={false} />)
    await user.tab()
    await user.tab()
    await user.keyboard('{Enter}')
    expect(screen.getByRole('button', { name: '前のボタン' })).toHaveFocus()
  })
})
