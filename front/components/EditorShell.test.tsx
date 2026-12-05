import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'
import { AuthContext } from '../lib/auth-context'
import { AUTH_FIXTURE } from '../lib/auth-fixture'
import { EditorShell } from './EditorShell'

// Monaco を出さず、テスト用の小さな textarea で body を編集できるようにする。
// EditorShell は children render-prop で body/setBody を受け取る設計なので、
// テストでは textarea を差し込むだけで dirty 管理や save フローを検証できる。
// useBlocker は data router (createMemoryRouter + RouterProvider) を要求するので
// MemoryRouter ではなく createMemoryRouter で wrap する。
function shellWith(props: {
  initialBody?: string
  /** 省略時は initialBody (サーバーの本文から編集を始めた形)。 */
  savedBody?: string | null
  onSave?: (body: string) => Promise<void>
  onSaved?: () => void
  onCancel?: () => void
  leftPane?: (api: { showEditor: () => void }) => ReactNode
}) {
  const {
    initialBody = '',
    savedBody = initialBody,
    onSave = async () => {},
    onSaved = () => {},
    onCancel = () => {},
    leftPane = () => <div data-testid="left-pane">sidebar</div>,
  } = props

  const router = createMemoryRouter([
    // パンくずで離れた先。離れたかどうかを、この文が出るかで見る。
    { path: '/storage/c/example-bucket/docs/', element: <p>docs の一覧</p> },
    {
      path: '*',
      element: (
        <EditorShell
          title="Edit"
          crumbs={[
            { label: 'lab-storage', to: '/storage/c/' },
            { label: 'example-bucket', to: '/storage/c/example-bucket/' },
            { label: 'docs', to: '/storage/c/example-bucket/docs/' },
          ]}
          savedBody={savedBody}
          initialBody={initialBody}
          onSave={onSave}
          onSaved={onSaved}
          onCancel={onCancel}
          leftPane={leftPane}
        >
          {({ body, setBody }) => (
            <textarea
              aria-label="Markdown body"
              value={body}
              onChange={e => setBody(e.target.value)}
            />
          )}
        </EditorShell>
      ),
    },
  ])
  return <AuthContext.Provider value={AUTH_FIXTURE}><RouterProvider router={router} /></AuthContext.Provider>
}

beforeEach(() => localStorage.clear())
afterEach(() => {
  vi.restoreAllMocks()
})

describe('EditorShell — saving', () => {
  it('保存すると本文をonSaveに渡してonSavedを呼ぶ', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined)
    const onSaved = vi.fn()
    const user = userEvent.setup()

    render(shellWith({ initialBody: 'hello', onSave, onSaved }))

    await user.click(screen.getByRole('button', { name: '保存' }))

    expect(onSave).toHaveBeenCalledWith('hello')
    expect(onSaved).toHaveBeenCalled()
    expect(localStorage.length).toBe(0)
  })

  it('保存に失敗したら onSaved を呼ばず、理由を出す', async () => {
    const onSave = vi.fn().mockRejectedValue(new Error('boom'))
    const onSaved = vi.fn()
    const user = userEvent.setup()
    render(shellWith({ initialBody: 'hello', onSave, onSaved }))

    await user.click(screen.getByRole('button', { name: '保存' }))
    expect(onSaved).not.toHaveBeenCalled()
    expect(await screen.findByText(/boom/)).toBeTruthy()
  })

  it('保存に記録する署名と、変える場所へのリンクを文で出す', () => {
    render(shellWith({ initialBody: '' }))
    expect(screen.getByText(/^署名:/)).toHaveTextContent('署名: tanaka（Settings › Accountで変更）')
    expect(screen.getByRole('link', { name: 'Settings › Account' })).toHaveAttribute('href', '/settings/account')
    expect(screen.queryByRole('textbox', { name: '編集者名' })).not.toBeInTheDocument()
  })

  it('見出しの上に接続・バケット・ディレクトリのパンくずを出す', () => {
    render(shellWith({ initialBody: '' }))
    const crumbs = screen.getByRole('navigation', { name: 'パンくず' })
    expect(within(crumbs).getAllByRole('link').map(link => link.textContent)).toEqual(['lab-storage', 'example-bucket', 'docs'])
  })
})

describe('EditorShell — 空の本文', () => {
  it('README がまだ無いと、空のままでは保存できない', async () => {
    const onSave = vi.fn()
    render(shellWith({ initialBody: '', savedBody: null, onSave }))
    expect(screen.getByRole('button', { name: '保存' })).toBeDisabled()
    expect(screen.getByText('本文を書くと保存できます。')).toBeInTheDocument()

    await userEvent.setup().type(screen.getByLabelText('Markdown body'), '# docs')
    expect(screen.getByRole('button', { name: '保存' })).toBeEnabled()
  })

  it('ある README の本文を空にして保存すると、確かめてから空の本文を渡して README を消す', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined)
    const onSaved = vi.fn()
    const user = userEvent.setup()
    render(shellWith({ initialBody: '# old', onSave, onSaved }))

    await user.clear(screen.getByLabelText('Markdown body'))
    await user.type(screen.getByLabelText('Markdown body'), '  ')
    await user.click(screen.getByRole('button', { name: '保存' }))
    expect(onSave).not.toHaveBeenCalled()

    const dialog = await screen.findByRole('dialog', { name: 'READMEを削除' })
    expect(dialog).toHaveTextContent('保存するとREADME.mdを削除します。')
    await user.click(within(dialog).getByRole('button', { name: '削除' }))
    expect(onSave).toHaveBeenCalledWith('')
    expect(onSaved).toHaveBeenCalled()
  })
})

describe('EditorShell — 履歴のバージョンから始める', () => {
  it('読み込んだバージョンが今の本文と違えば、何も変えなくても変更ありとして扱う', async () => {
    const onCancel = vi.fn()
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false)
    render(shellWith({ initialBody: '# old version', savedBody: '# current', onCancel }))

    expect(screen.getByLabelText('Markdown body')).toHaveValue('# old version')
    await userEvent.setup().click(screen.getByRole('button', { name: 'キャンセル' }))
    expect(confirmSpy).toHaveBeenCalledTimes(1)
    expect(onCancel).not.toHaveBeenCalled()
  })
})

describe('EditorShell — 離脱の警告', () => {
  it('何も変えていなければ確認なしでキャンセルできる', async () => {
    const onCancel = vi.fn()
    const user = userEvent.setup()
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true)

    render(shellWith({ initialBody: 'hello', onCancel }))
    await user.click(screen.getByRole('button', { name: 'キャンセル' }))

    // dirty=false なので confirm は呼ばれない
    expect(confirmSpy).not.toHaveBeenCalled()
    expect(onCancel).toHaveBeenCalledTimes(1)
  })

  it('本文を変えた後のキャンセルは確認し、断ればキャンセルしない', async () => {
    const onCancel = vi.fn()
    const user = userEvent.setup()
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false)

    render(shellWith({ initialBody: 'hello', onCancel }))
    // body を編集 → dirty
    const ta = screen.getByLabelText('Markdown body')
    await user.click(ta)
    await user.type(ta, ' world')

    await user.click(screen.getByRole('button', { name: 'キャンセル' }))
    expect(confirmSpy).toHaveBeenCalledTimes(1)
    expect(onCancel).not.toHaveBeenCalled()
  })

  it('本文を変えた後でも確認に応じればキャンセルする', async () => {
    const onCancel = vi.fn()
    const user = userEvent.setup()
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true)

    render(shellWith({ initialBody: 'hello', onCancel }))
    const ta = screen.getByLabelText('Markdown body')
    await user.click(ta)
    await user.type(ta, '!')

    await user.click(screen.getByRole('button', { name: 'キャンセル' }))
    expect(confirmSpy).toHaveBeenCalledTimes(1)
    expect(onCancel).toHaveBeenCalledTimes(1)
  })

  it('本文を変えたままパンくずで離れようとすると確かめ、断れば編集を続ける', async () => {
    const user = userEvent.setup()
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false)
    render(shellWith({ initialBody: 'hello' }))
    await user.type(screen.getByLabelText('Markdown body'), '!')

    await user.click(screen.getByRole('link', { name: 'docs' }))
    expect(confirmSpy).toHaveBeenCalledTimes(1)
    expect(screen.getByLabelText('Markdown body')).toHaveValue('hello!')
    expect(screen.queryByText('docs の一覧')).toBeNull()
  })

  it('保存した後の移動は確かめない', async () => {
    const user = userEvent.setup()
    const confirmSpy = vi.spyOn(window, 'confirm')
    render(shellWith({ initialBody: 'hello' }))
    await user.type(screen.getByLabelText('Markdown body'), '!')
    await user.click(screen.getByRole('button', { name: '保存' }))

    await user.click(screen.getByRole('link', { name: 'docs' }))
    expect(await screen.findByText('docs の一覧')).toBeInTheDocument()
    expect(confirmSpy).not.toHaveBeenCalled()
  })

  it('本文を変えている間だけ beforeunload を登録し、戻せば外す', async () => {
    const addSpy = vi.spyOn(window, 'addEventListener')
    const removeSpy = vi.spyOn(window, 'removeEventListener')
    const user = userEvent.setup()

    render(shellWith({ initialBody: 'hello' }))
    // 初期は dirty=false → beforeunload は登録されていない
    expect(
      addSpy.mock.calls.some(([type]) => type === 'beforeunload'),
    ).toBe(false)

    // 編集 → dirty=true → 登録される
    const ta = screen.getByLabelText('Markdown body')
    await user.click(ta)
    await user.type(ta, 'x')
    expect(
      addSpy.mock.calls.some(([type]) => type === 'beforeunload'),
    ).toBe(true)

    // 入力を元に戻す → dirty=false → 登録解除される
    await user.clear(ta)
    await user.type(ta, 'hello')
    expect(
      removeSpy.mock.calls.some(([type]) => type === 'beforeunload'),
    ).toBe(true)
  })
})

describe('EditorShell — layout', () => {
  it('左のサイドバーに leftPane を描く', () => {
    const { container } = render(shellWith({ initialBody: '' }))
    expect(container.querySelector('.editpage__sidebar')).toContainElement(screen.getByTestId('left-pane'))
  })

  it('開閉ボタンを押すとサイドバーの mobile-open 属性が切り替わる', async () => {
    const user = userEvent.setup()
    const { container } = render(shellWith({ initialBody: '' }))

    const sidebar = container.querySelector('.editpage__sidebar')!
    // 初期: 閉じている (= data-mobile-open="false")。デスクトップでは CSS により
    // 常時表示されるが、この属性自体はモバイル時の表示判定に使う。
    expect(sidebar.getAttribute('data-mobile-open')).toBe('false')

    const toggle = screen.getByRole('button', { name: /ファイル参照/ })
    expect(toggle.getAttribute('aria-expanded')).toBe('false')

    await user.click(toggle)
    expect(sidebar.getAttribute('data-mobile-open')).toBe('true')
    expect(screen.getByRole('button', { name: /閉じる/ })).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: /閉じる/ }).getAttribute('aria-expanded'),
    ).toBe('true')

    // もう一度押すと閉じる
    await user.click(screen.getByRole('button', { name: /閉じる/ }))
    expect(sidebar.getAttribute('data-mobile-open')).toBe('false')
  })
})

describe('EditorShell — プレビュー', () => {
  it('「プレビュー」を押すと保存前の本文を Markdown で描き、「編集」で同じエディタに戻る', async () => {
    const user = userEvent.setup()
    render(shellWith({ initialBody: '# 見出し' }))

    const editor = screen.getByRole('textbox', { name: 'Markdown body' })
    await user.type(editor, '\n\n- 追記')
    expect(screen.getByRole('button', { name: '編集' })).toHaveAttribute('aria-pressed', 'true')

    await user.click(screen.getByRole('button', { name: 'プレビュー' }))

    expect(screen.getByRole('button', { name: 'プレビュー' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('heading', { name: '見出し' })).toBeInTheDocument()
    expect(screen.getByRole('listitem')).toHaveTextContent('追記')
    // エディタは作り直さずに隠す (取り消しの履歴とカーソルを残すため)。
    expect(editor).not.toBeVisible()

    await user.click(screen.getByRole('button', { name: '編集' }))

    expect(screen.getByRole('textbox', { name: 'Markdown body' })).toBe(editor)
    expect(editor).toBeVisible()
    expect(editor).toHaveValue('# 見出し\n\n- 追記')
    expect(screen.queryByRole('heading', { name: '見出し' })).toBeNull()
  })

  it('プレビューの中のリンクを押しても、編集ページから移らない', async () => {
    const user = userEvent.setup()
    render(shellWith({ initialBody: '[spec.md](./spec.md)' }))
    await user.click(screen.getByRole('button', { name: 'プレビュー' }))

    const link = screen.getByRole('link', { name: 'spec.md' })
    const click = new MouseEvent('click', { bubbles: true, cancelable: true })
    link.dispatchEvent(click)

    expect(click.defaultPrevented).toBe(true)
  })

  it('編集とプレビューのボタンは、名前の付いたグループにまとめる', () => {
    render(shellWith({ initialBody: '' }))
    const group = screen.getByRole('group', { name: '表示' })
    expect(within(group).getAllByRole('button').map(button => button.textContent)).toEqual(['編集', 'プレビュー'])
  })

  it('左のサイドバーから showEditor を呼ぶと、プレビュー中でもエディタに戻る', async () => {
    const user = userEvent.setup()
    render(shellWith({
      initialBody: 'hello',
      leftPane: ({ showEditor }) => <button type="button" onClick={showEditor}>リンクを挿入</button>,
    }))

    const editor = screen.getByRole('textbox', { name: 'Markdown body' })
    await user.click(screen.getByRole('button', { name: 'プレビュー' }))
    expect(editor).not.toBeVisible()

    await user.click(screen.getByRole('button', { name: 'リンクを挿入' }))

    expect(screen.getByRole('button', { name: '編集' })).toHaveAttribute('aria-pressed', 'true')
    expect(editor).toBeVisible()
  })
})
