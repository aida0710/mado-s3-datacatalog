import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PlayerDeckProvider, usePlayerDeck } from '../lib/playerDeck'
import { PinnedPreviewsProvider, usePinnedPreviews } from '../lib/pinnedPreviews'
import { BOTTOM_DOCK_HEIGHT_STORAGE_KEY } from '../lib/useBottomDockResize'
import { UNDO_WINDOW_MS } from '../lib/useUndoableClear'
import { BottomDock } from './BottomDock'
import { previewHeadOf } from '../tests/previewHead'

// x.bin / y.bin のカードは中身をスニッフするようになったので、NUL を返して
// バイナリ (=「プレビュー非対応」) に落とす。
// audioUrl / mediaAnalyze は同居する PlayerDeck が呼ぶ。mediaAnalyze は reject させて
// おけば PlayerDeck 側の .catch が拾い、波形なしで続行する (本テストの関心外)。
vi.mock('../lib/api/client', () => ({
  api: {
    downloadUrl: vi.fn(() => 'http://x/dl'),
    textPreviewUrl: vi.fn(() => 'http://x/text'),
    readHead: vi.fn(async () => previewHeadOf(new Uint8Array([0x00]))),
    audioUrl: vi.fn(() => 'http://x/audio'),
    mediaAnalyze: vi.fn(async () => { throw new Error('unavailable') }),
  },
}))

// カードとトラックの名前の下に出す接続名は、接続の一覧から引く。
vi.mock('../lib/api/connections-client', () => ({
  connectionsClient: {
    listConnections: vi.fn(async () => [
      { id: 'c', name: 'Example storage' },
      { id: 'other', name: 'Other storage' },
    ]),
  },
}))

// jsdom の HTMLMediaElement は play/pause 未実装 (PlayerDeck.test.tsx と同じ対策)
beforeEach(() => {
  window.HTMLMediaElement.prototype.play = vi.fn().mockResolvedValue(undefined)
  window.HTMLMediaElement.prototype.pause = vi.fn()
})

function AddTrackButton() {
  const deck = usePlayerDeck()
  return (
    <button onClick={() => deck.addTrack({ label: 'ch1', connectionId: 'c', bucket: 'b', key: 'ch1.wav' })}>
      addTrack
    </button>
  )
}

// key は NUL を返す readHead mock でバイナリ判定に落ち、カード本体が重い
// プレビューを描画しない (PreviewDrawer.test.tsx の 'file.xyz' と同じ発想)。
function AddPinButton({ k = 'x.bin', connectionId = 'c' }: { k?: string; connectionId?: string }) {
  const { addPin } = usePinnedPreviews()
  return (
    <button onClick={() => addPin({ connectionId, bucket: 'b', key: k })}>
      addPin:{connectionId}:{k}
    </button>
  )
}

function setup(extra?: React.ReactNode) {
  return render(
    <PlayerDeckProvider>
      <PinnedPreviewsProvider>
        <AddTrackButton />
        <AddPinButton />
        {extra}
        <BottomDock />
      </PinnedPreviewsProvider>
    </PlayerDeckProvider>,
  )
}

describe('BottomDock - 表示分岐', () => {
  it('デッキ 0 トラック & ピン 0 件では何も描画しない', () => {
    setup()
    expect(document.querySelector('.bottom-dock')).toBeNull()
    expect(screen.queryByText(/同期プレイヤー/)).not.toBeInTheDocument()
    expect(screen.queryByText(/ピン留め \(/)).not.toBeInTheDocument()
  })

  it('デッキのみ: プレイヤーセクションだけが出る', () => {
    setup()
    fireEvent.click(screen.getByText('addTrack'))
    expect(screen.getByText(/同期プレイヤー/)).toBeInTheDocument()
    expect(screen.queryByText(/ピン留め \(/)).not.toBeInTheDocument()
  })

  it('ピンのみ: ピン留めセクションだけが出る', () => {
    setup()
    fireEvent.click(screen.getByText('addPin:c:x.bin'))
    expect(screen.getByText(/ピン留め（1）/)).toBeInTheDocument()
    expect(screen.queryByText(/同期プレイヤー/)).not.toBeInTheDocument()
  })

  it('両方あるときは 2 セクションが単一の fixed コンテナに同居する', () => {
    setup()
    fireEvent.click(screen.getByText('addTrack'))
    fireEvent.click(screen.getByText('addPin:c:x.bin'))
    expect(screen.getByText(/同期プレイヤー/)).toBeInTheDocument()
    expect(screen.getByText(/ピン留め（1）/)).toBeInTheDocument()
    // 画面下に固定する箱 (.bottom-dock) を二重に重ねない
    expect(document.querySelectorAll('.bottom-dock')).toHaveLength(1)
  })
})

describe('BottomDock - ピンセクション操作', () => {
  it('カードがグリッドに描画され、「全部外す」で全ピンが消える。しばらくは元に戻せ、過ぎるとドックごと消える', async () => {
    setup(<AddPinButton k="y.bin" />)
    fireEvent.click(screen.getByText('addPin:c:x.bin'))
    fireEvent.click(screen.getByText('addPin:c:y.bin'))
    expect(screen.getByText(/ピン留め（2）/)).toBeInTheDocument()
    expect(await screen.findAllByText(/プレビュー非対応/)).toHaveLength(2)

    vi.useFakeTimers()
    try {
      fireEvent.click(screen.getByText('全部外す'))
      expect(screen.queryByText(/プレビュー非対応/)).not.toBeInTheDocument()
      expect(screen.getByRole('status')).toHaveTextContent('ピンを全部外しました（2件）')
      fireEvent.click(screen.getByRole('button', { name: '元に戻す' }))
      expect(screen.getByText(/ピン留め（2）/)).toBeInTheDocument()

      fireEvent.click(screen.getByText('全部外す'))
      act(() => { vi.advanceTimersByTime(UNDO_WINDOW_MS) })
      expect(document.querySelector('.bottom-dock')).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })

  it('折りたたみトグルでカードが隠れる (ヘッダは残る)', async () => {
    setup()
    fireEvent.click(screen.getByText('addPin:c:x.bin'))
    expect(await screen.findByText(/プレビュー非対応/)).toBeInTheDocument()
    fireEvent.click(screen.getByText(/ピン留め（1）/))
    expect(screen.queryByText(/プレビュー非対応/)).not.toBeInTheDocument()
    expect(screen.getByText(/ピン留め（1）/)).toBeInTheDocument()
    // 再展開で戻る
    fireEvent.click(screen.getByText(/ピン留め（1）/))
    expect(await screen.findByText(/プレビュー非対応/)).toBeInTheDocument()
  })

  it('同じ名前のファイルを別の接続から留めると、カードの名前の下の接続名を強調して見分けられる', async () => {
    setup(<AddPinButton connectionId="other" />)
    fireEvent.click(screen.getByText('addPin:c:x.bin'))
    fireEvent.click(screen.getByText('addPin:other:x.bin'))
    expect(await screen.findByText('Example storage', { selector: 'strong' })).toBeInTheDocument()
    expect(screen.getByText('Other storage', { selector: 'strong' })).toBeInTheDocument()
    const paths = screen.getAllByRole('button', { name: 'パスをコピー: s3://b/x.bin' })
    expect(paths.map(path => path.getAttribute('title')))
      .toEqual(['Example storage\ns3://b/x.bin', 'Other storage\ns3://b/x.bin'])
  })

  it('カードの ✕ で個別に外れる', () => {
    setup()
    fireEvent.click(screen.getByText('addPin:c:x.bin'))
    fireEvent.click(screen.getByRole('button', { name: /ピン留めを解除/ }))
    expect(document.querySelector('.bottom-dock')).toBeNull()
  })
})

describe('BottomDock - 高さの変更', () => {
  beforeEach(() => localStorage.removeItem(BOTTOM_DOCK_HEIGHT_STORAGE_KEY))
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('上端の境目は名前つきの separator で、上下の矢印キーで高さを変えて覚える', () => {
    // jsdom はレイアウトしないので、スクロールする部分の今の高さを 300px とする。
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(300)
    setup()
    fireEvent.click(screen.getByText('addPin:c:x.bin'))
    const handle = screen.getByRole('separator', { name: 'ドックの高さを変更（上下キーで調整）' })
    expect(handle).toHaveAttribute('aria-orientation', 'horizontal')
    expect(handle).toHaveAttribute('aria-valuemin', '96')
    expect(handle).toHaveAttribute('aria-valuenow', '300')

    fireEvent.keyDown(handle, { key: 'ArrowUp' })
    expect(document.querySelector<HTMLElement>('.bottom-dock-scroll')?.style.maxHeight).toBe('min(316px, 80vh)')
    expect(localStorage.getItem(BOTTOM_DOCK_HEIGHT_STORAGE_KEY)).toBe('316')

    fireEvent.keyDown(handle, { key: 'ArrowDown' })
    expect(localStorage.getItem(BOTTOM_DOCK_HEIGHT_STORAGE_KEY)).toBe('284')
  })

  it('同期プレイヤーがある間は、上端に留めた再生の行の高さを書き、Tab で移る先をその下まで送らせる', () => {
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(45)
    const { unmount } = setup()
    fireEvent.click(screen.getByText('addTrack'))
    expect(document.documentElement.style.getPropertyValue('--dock-transport-bar-height')).toBe('45px')
    unmount()
    expect(document.documentElement.style.getPropertyValue('--dock-transport-bar-height')).toBe('')
  })

  it('境目の上限 (aria-valuemax) は、中身が画面の 80% より低ければ中身の高さにする', () => {
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(115)
    const scrollHeight = vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(115)
    setup()
    fireEvent.click(screen.getByText('addPin:c:x.bin'))
    const handle = screen.getByRole('separator', { name: 'ドックの高さを変更（上下キーで調整）' })
    expect(handle).toHaveAttribute('aria-valuenow', '115')
    expect(handle).toHaveAttribute('aria-valuemax', '115')
    cleanup()

    scrollHeight.mockReturnValue(5000)
    setup()
    fireEvent.click(screen.getByText('addPin:c:x.bin'))
    expect(screen.getByRole('separator')).toHaveAttribute('aria-valuemax', String(Math.round(window.innerHeight * 0.8)))
  })

  it('上限まで広げて高さが変わらない間も、中身が増えたら境目の上限を測り直す', () => {
    const resizeCallbacks: Array<() => void> = []
    const observed: Element[] = []
    vi.stubGlobal('ResizeObserver', class {
      constructor(callback: () => void) { resizeCallbacks.push(callback) }
      observe(element: Element) { observed.push(element) }
      unobserve() {}
      disconnect() {}
    })
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(115)
    const scrollHeight = vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(115)
    setup()
    fireEvent.click(screen.getByText('addPin:c:x.bin'))
    const content = document.querySelector('.bottom-dock-scroll > div')
    expect(content).not.toBeNull()
    expect(observed).toContain(content)

    scrollHeight.mockReturnValue(300)
    act(() => resizeCallbacks.forEach(callback => callback()))
    expect(screen.getByRole('separator')).toHaveAttribute('aria-valuemax', '300')
  })

  it('覚えた高さで開き、変えていなければ preview.css の既定の上限のまま', () => {
    const { unmount } = setup()
    fireEvent.click(screen.getByText('addPin:c:x.bin'))
    expect(document.querySelector<HTMLElement>('.bottom-dock-scroll')?.style.maxHeight).toBe('')
    unmount()

    localStorage.setItem(BOTTOM_DOCK_HEIGHT_STORAGE_KEY, '200')
    setup()
    fireEvent.click(screen.getByText('addPin:c:x.bin'))
    expect(document.querySelector<HTMLElement>('.bottom-dock-scroll')?.style.maxHeight).toBe('min(200px, 80vh)')
  })
})
