import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ActionMenu, type MenuItem } from './ActionMenu'
import { urlCopyItem } from './urlCopyItem'

vi.mock('@mado/design-system/clipboard', () => ({
  copyText: vi.fn(async () => true),
}))

afterEach(() => {
  vi.restoreAllMocks()
})

// getBoundingClientRect の最小モック。top / bottom だけ effect が参照する。
const rect = (top: number, bottom: number): DOMRect =>
  ({
    top, bottom, left: 0, right: 20, width: 20, height: bottom - top, x: 0, y: top,
    toJSON: () => ({}),
  }) as DOMRect

describe('ActionMenu - ダウンロード項目の揃え', () => {
  // ダウンロード項目 (<a>) は親の td の text-align: right を継承して右寄せにならないよう、
  // コピー項目 (<button>) と同じ共通の項目の形 (左寄せを明示した .menu-item) を使う。
  it('ダウンロードのリンクもコピー項目と同じ形 (左寄せ) になる', async () => {
    const user = userEvent.setup()
    const items: MenuItem[] = [
      { kind: 'download', label: 'このファイルをダウンロード', href: 'http://x/dl', filename: 'f.bin' },
      { kind: 'copy', label: 'S3 URLをコピー', value: 's3://b/k' },
    ]
    render(<ActionMenu items={items} />)
    await user.click(screen.getByRole('button', { name: '操作' }))
    const dl = screen.getByRole('menuitem', { name: 'このファイルをダウンロード' })
    const copy = screen.getByRole('menuitem', { name: /S3 URLをコピー/ })
    expect(dl).toHaveClass('menu-item')
    expect(copy).toHaveClass('menu-item')
  })
})

describe('ActionMenu - キーボードで閉じる', () => {
  const items: MenuItem[] = [
    { kind: 'copy', label: 'A', value: 'a' },
    { kind: 'copy', label: 'B', value: 'b' },
  ]

  // トリガーの onKeyDown は Enter/Space だけ止める (行の誤発火防止)。Escape は
  // 止めないので、開いた直後にトリガーへフォーカスが残った状態でも document の
  // keydown リスナに届き、メニューを閉じられる。
  it('Escape で閉じ、トリガーにフォーカスが残る', async () => {
    const user = userEvent.setup()
    render(<ActionMenu items={items} />)
    const trigger = screen.getByRole('button', { name: '操作' })
    await user.click(trigger)
    expect(screen.getByRole('menu')).toBeInTheDocument()
    // click 後もトリガーがフォーカスを保持している。そのまま Escape で閉じる。
    expect(trigger).toHaveFocus()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })
})

describe('ActionMenu - 開く向き (トップレイヤー + fixed)', () => {
  const items: MenuItem[] = [
    { kind: 'copy', label: 'A', value: 'a' },
    { kind: 'copy', label: 'B', value: 'b' },
  ]

  it('メニューは popover としてトップレイヤーに開き、DOM の上ではトリガーのそばに置く', async () => {
    const user = userEvent.setup()
    const { container } = render(<ActionMenu items={items} />)
    const trigger = screen.getByRole('button', { name: '操作' })
    vi.spyOn(trigger, 'getBoundingClientRect').mockReturnValue(rect(80, 100))
    await user.click(trigger)
    const menu = screen.getByRole('menu')
    // overflow ラッパーにクリップされないようトップレイヤーに出しつつ、モーダルのダイアログの
    // 中から開いても操作できるよう、部品の中に置く。
    expect(menu).toHaveAttribute('popover', 'manual')
    expect(container).toContainElement(menu)
  })

  it('トリガーの下に余裕があれば下に開く', async () => {
    const user = userEvent.setup()
    render(<ActionMenu items={items} />)
    const trigger = screen.getByRole('button', { name: '操作' })
    vi.spyOn(trigger, 'getBoundingClientRect').mockReturnValue(rect(80, 100))
    await user.click(trigger)
    const menu = screen.getByRole('menu')
    expect(menu.style.top).not.toBe('auto') // r.bottom + gap
    expect(menu.style.bottom).toBe('auto')
  })

  it('トリガーが画面下端に近ければ上に開く', async () => {
    const user = userEvent.setup()
    render(<ActionMenu items={items} />)
    const trigger = screen.getByRole('button', { name: '操作' })
    // jsdom の既定 window.innerHeight=768。下端付近に置くと下に収まらない。
    vi.spyOn(trigger, 'getBoundingClientRect').mockReturnValue(rect(740, 760))
    await user.click(trigger)
    const menu = screen.getByRole('menu')
    expect(menu.style.bottom).not.toBe('auto')
    expect(menu.style.top).toBe('auto')
  })
})

// スマホ幅で「横に突き抜ける」不具合の回帰テスト。トリガーの右端にそろえるだけだと、
// トリガーが画面左寄り (パンくず等) にあるとき、メニューの左端が負の座標へ回り込んで見切れる。
describe('ActionMenu - 横方向の画面内収め', () => {
  const items: MenuItem[] = [
    { kind: 'copy', label: 'A', value: 'a' },
    { kind: 'copy', label: 'B', value: 'b' },
  ]
  const MENU_MIN_WIDTH = 280
  const MARGIN = 8

  // jsdom の innerWidth は getter なので defineProperty で差し替える。
  const setViewportWidth = (w: number) => {
    Object.defineProperty(window, 'innerWidth', { value: w, configurable: true, writable: true })
  }
  const originalWidth = window.innerWidth
  afterEach(() => setViewportWidth(originalWidth))

  it('トリガーが右端から遠ければ左端を画面内に収める', async () => {
    const user = userEvent.setup()
    render(<ActionMenu items={items} />)
    const trigger = screen.getByRole('button', { name: '操作' })
    // rect() のトリガは left=0/right=20 — 画面左端。素朴に右端をそろえると左端が -260px になる。
    vi.spyOn(trigger, 'getBoundingClientRect').mockReturnValue(rect(80, 100))
    await user.click(trigger)
    const menu = screen.getByRole('menu')

    expect(parseFloat(menu.style.left)).toBeGreaterThanOrEqual(MARGIN)
  })

  it('phone 幅ではメニューを画面幅に縮める', async () => {
    const user = userEvent.setup()
    setViewportWidth(260)
    render(<ActionMenu items={items} />)
    const trigger = screen.getByRole('button', { name: '操作' })
    vi.spyOn(trigger, 'getBoundingClientRect').mockReturnValue(rect(80, 100))
    await user.click(trigger)
    const menu = screen.getByRole('menu')

    // 幅が画面の幅から左右の余白を引いた分を超えず、左端も画面内に収まる。
    expect(parseFloat(menu.style.width)).toBe(260 - MARGIN * 2)
    expect(parseFloat(menu.style.left)).toBe(MARGIN)
  })

  it('中身が狭ければ下限の幅で開く', async () => {
    const user = userEvent.setup()
    setViewportWidth(1600)
    render(<ActionMenu items={items} />)
    const trigger = screen.getByRole('button', { name: '操作' })
    vi.spyOn(trigger, 'getBoundingClientRect').mockReturnValue(rect(80, 100))
    await user.click(trigger)
    const menu = screen.getByRole('menu')

    expect(parseFloat(menu.style.width)).toBe(MENU_MIN_WIDTH)
  })

  it('下限の幅を渡すと、短い操作だけのメニューはその幅で開く', async () => {
    const user = userEvent.setup()
    setViewportWidth(1600)
    render(<ActionMenu items={[{ kind: 'action', label: '削除', onSelect: () => {} }]} minWidth={160} />)
    const trigger = screen.getByRole('button', { name: '操作' })
    vi.spyOn(trigger, 'getBoundingClientRect').mockReturnValue(rect(80, 100))
    await user.click(trigger)

    expect(parseFloat(screen.getByRole('menu').style.width)).toBe(160)
  })
})

// 上部バーのユーザーメニュー (デザインシステムの UserMenu) と同じキーボード操作。
describe('ActionMenu - キーボードで開いて項目を移る', () => {
  const items: MenuItem[] = [
    { kind: 'action', label: 'ピン留め', onSelect: () => {} },
    { kind: 'copy', label: 'Web URLをコピー', value: 'http://x/w' },
    { kind: 'copy', label: 'S3 URLをコピー', value: 's3://b/k' },
  ]

  it('Enter で開くと最初の項目へ移り、↓ ↑ Home End で項目を移る', async () => {
    const user = userEvent.setup()
    render(<ActionMenu items={items} />)
    screen.getByRole('button', { name: '操作' }).focus()
    await user.keyboard('{Enter}')
    const menuItems = screen.getAllByRole('menuitem')
    expect(menuItems[0]).toHaveFocus()
    await user.keyboard('{ArrowDown}')
    expect(menuItems[1]).toHaveFocus()
    await user.keyboard('{End}')
    expect(menuItems[2]).toHaveFocus()
    // 端では反対側へ回り込む (ユーザーメニューと同じ)。
    await user.keyboard('{ArrowDown}')
    expect(menuItems[0]).toHaveFocus()
    await user.keyboard('{ArrowUp}')
    expect(menuItems[2]).toHaveFocus()
    await user.keyboard('{Home}')
    expect(menuItems[0]).toHaveFocus()
  })

  it('閉じたトリガーで ↓ を押すと最初の項目、↑ を押すと最後の項目を選んで開く', async () => {
    const user = userEvent.setup()
    render(<ActionMenu items={items} />)
    const trigger = screen.getByRole('button', { name: '操作' })
    trigger.focus()
    await user.keyboard('{ArrowDown}')
    expect(screen.getByRole('menuitem', { name: 'ピン留め' })).toHaveFocus()
    await user.keyboard('{Escape}')
    await user.keyboard('{ArrowUp}')
    expect(screen.getByRole('menuitem', { name: /S3 URLをコピー/ })).toHaveFocus()
  })

  it('項目の中で Escape を押すとメニューを閉じてトリガーへ戻り、先に待っていた Escape の受け手には止めた印を付ける', async () => {
    const user = userEvent.setup()
    // メニューより先に document で Escape を待つ受け手 (開いているプレビューのドロワー)。
    const earlierListener = vi.fn((event: KeyboardEvent) => event.defaultPrevented)
    document.addEventListener('keydown', earlierListener)
    render(<ActionMenu items={items} />)
    const trigger = screen.getByRole('button', { name: '操作' })
    trigger.focus()
    await user.keyboard('{Enter}')
    await user.keyboard('{Escape}')
    document.removeEventListener('keydown', earlierListener)
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()
    expect(earlierListener).toHaveLastReturnedWith(true)
  })

  it('Tab でメニューを閉じ、次の要素へ進む', async () => {
    const user = userEvent.setup()
    render(<><ActionMenu items={items} /><button type="button">次のボタン</button></>)
    screen.getByRole('button', { name: '操作' }).focus()
    await user.keyboard('{Enter}')
    await user.tab()
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: '次のボタン' })).toHaveFocus()
  })

  it('後ろに止まり先が無くても、Tab でメニューを閉じる', async () => {
    const user = userEvent.setup()
    render(<ActionMenu items={items} />)
    screen.getByRole('button', { name: '操作' }).focus()
    await user.keyboard('{Enter}')
    await user.tab()
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })

  it('Shift+Tab でメニューを閉じ、トリガーの前の要素へ戻る', async () => {
    const user = userEvent.setup()
    render(<><button type="button">前のボタン</button><ActionMenu items={items} /></>)
    screen.getByRole('button', { name: '操作' }).focus()
    await user.keyboard('{Enter}')
    await user.tab({ shift: true })
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: '前のボタン' })).toHaveFocus()
  })

  it('マウスで開いてトリガーにフォーカスがあるときも、Tab でメニューを閉じる', async () => {
    const user = userEvent.setup()
    render(<><ActionMenu items={items} /><button type="button">次のボタン</button></>)
    await user.click(screen.getByRole('button', { name: '操作' }))
    await user.tab()
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: '次のボタン' })).toHaveFocus()
  })

  it('項目を選ぶとメニューを閉じてトリガーへフォーカスを戻す', async () => {
    const user = userEvent.setup()
    const onSelect = vi.fn()
    render(<ActionMenu items={[{ kind: 'action', label: 'ピン留め', onSelect }]} />)
    const trigger = screen.getByRole('button', { name: '操作' })
    trigger.focus()
    await user.keyboard('{Enter}')
    await user.keyboard('{Enter}')
    expect(onSelect).toHaveBeenCalledOnce()
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()
  })

  it('取り消せない操作の項目だけを危険な操作の色にする', async () => {
    const user = userEvent.setup()
    render(<ActionMenu items={[
      { kind: 'action', label: 'デフォルトにする', onSelect: () => {} },
      { kind: 'action', label: '削除', onSelect: () => {}, danger: true },
    ]} />)
    await user.click(screen.getByRole('button', { name: '操作' }))
    expect(screen.getByRole('menuitem', { name: 'デフォルトにする' })).not.toHaveClass('danger')
    expect(screen.getByRole('menuitem', { name: '削除' })).toHaveClass('danger')
  })

  it('マウスで開いたときはトリガーにフォーカスを残す', async () => {
    const user = userEvent.setup()
    render(<ActionMenu items={items} />)
    const trigger = screen.getByRole('button', { name: '操作' })
    await user.click(trigger)
    expect(screen.getByRole('menu')).toBeInTheDocument()
    expect(trigger).toHaveFocus()
  })
})

describe('ActionMenu - コピーする値の見せ方', () => {
  const WEB_URL = 'http://x/storage/c/b/samples/?preview=samples%2F%E5%8F%8E%E9%8C%B2%E3%83%A1%E3%83%A2.txt'

  it('URL の項目は、メニューにはパーセント符号を戻して見せ、コピーは符号のままの URL を載せる', async () => {
    const user = userEvent.setup()
    const { copyText } = await import('@mado/design-system/clipboard')
    render(<ActionMenu items={[urlCopyItem({ label: 'Web URLをコピー', url: WEB_URL })]} />)
    await user.click(screen.getByRole('button', { name: '操作' }))
    const item = screen.getByRole('menuitem', { name: /Web URLをコピー/ })
    expect(item).toHaveTextContent('http://x/storage/c/b/samples/?preview=samples/収録メモ.txt')
    expect(item).toHaveAttribute('title', 'http://x/storage/c/b/samples/?preview=samples/収録メモ.txt')
    await user.click(item)
    expect(copyText).toHaveBeenLastCalledWith(WEB_URL)
  })

  it('S3 URL は、キーに % を含んでもそのまま見せる', async () => {
    const user = userEvent.setup()
    render(<ActionMenu items={[{ kind: 'copy', label: 'S3 URLをコピー', value: 's3://b/100%25.txt' }]} />)
    await user.click(screen.getByRole('button', { name: '操作' }))
    expect(screen.getByRole('menuitem', { name: /S3 URLをコピー/ })).toHaveTextContent('s3://b/100%25.txt')
  })
})

describe('ActionMenu - コピーしたあとの吹き出し', () => {
  it('コピーが済んだら、項目の名前ではなく「コピーしました」と出す', async () => {
    const user = userEvent.setup()
    render(<ActionMenu items={[{ kind: 'copy', label: 'S3 URLをコピー', value: 's3://b/k' }]} />)
    await user.click(screen.getByRole('button', { name: '操作' }))
    await user.click(screen.getByRole('menuitem', { name: /S3 URLをコピー/ }))
    expect(await screen.findByRole('status')).toHaveTextContent('コピーしました')
  })
})
