import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '@mado/design-system/http'
import { TarEntryModal } from './TarEntryModal'
import { PinnedPreviewsProvider, usePinnedPreviews } from '../lib/pinnedPreviews'
import { PlayerDeckProvider, usePlayerDeck } from '../lib/playerDeck'

vi.mock('../lib/api/client', () => ({
  api: {
    // 本物と同じく **相対パス** を返す (絶対 URL を返すとコピー値のバグを見逃す)。
    tarEntryUrl: vi.fn(() => '/api/internal/storage/c/preview/tar-entry?bucket=b&key=a.tar&entry=x'),
    readHead: vi.fn(async () => previewHeadOf(new Uint8Array(0))),
  },
}))
vi.mock('@mado/design-system/clipboard', () => ({
  copyText: vi.fn(async () => true),
}))
vi.mock('./PreviewVideo', () => ({
  PreviewVideo: ({ entryPath }: { entryPath?: string }) => (
    <div data-testid="preview-video">video:{entryPath}</div>
  ),
}))
// 画像の本文は ImageView が自分で取得する。
vi.mock('../lib/api/http', () => ({
  fetchApiResponse: vi.fn(async () => ({ blob: async () => new Blob([new Uint8Array(2048)], { type: 'image/png' }) })),
}))
vi.mock('./PreviewAudio', () => ({
  PreviewAudio: ({ entryPath }: { entryPath?: string }) => (
    <div data-testid="preview-audio">audio:{entryPath}</div>
  ),
}))

import { api } from '../lib/api/client'
import { copyText } from '@mado/design-system/clipboard'
import { previewHeadOf } from '../tests/previewHead'


afterEach(() => {
  vi.clearAllMocks()
})

function renderEntry(name: string) {
  render(
    <TarEntryModal
      connectionId="c"
      bucket="b"
      archiveKey="a.tar"
      entry={{ name, size: 7, type: '' }}
      onClose={() => {}}
    />,
  )
}

describe('TarEntryModal - 全文コピー', () => {
  it('.json エントリは整形した全文をコピーする', async () => {
    vi.mocked(api.readHead).mockResolvedValue(previewHeadOf('{"a":1}'))
    renderEntry('x.json')
    // テキスト読み込み後にコピーボタンが現れる
    const button = await screen.findByRole('button', { name: '内容をコピー' })
    await userEvent.click(button)
    expect(copyText).toHaveBeenCalledWith('{\n  "a": 1\n}')
  })

  it('.jsonl エントリは整形せずそのままコピーする', async () => {
    vi.mocked(api.readHead).mockResolvedValue(previewHeadOf('{"a":1}\n{"b":2}'))
    renderEntry('x.jsonl')
    const button = await screen.findByRole('button', { name: '内容をコピー' })
    await userEvent.click(button)
    expect(copyText).toHaveBeenCalledWith('{"a":1}\n{"b":2}')
  })
})

describe('TarEntryModal - 表示形式', () => {
  it('帯に行数と表示形式を出し、整形した .json に色を付ける', async () => {
    vi.mocked(api.readHead).mockResolvedValue(previewHeadOf('{"a":1}'))
    renderEntry('meta/x.json')
    expect(await screen.findByLabelText('表示形式')).toHaveValue('auto')
    expect(screen.getByRole('option', { name: '自動（JSON）' })).toBeInTheDocument()
    expect(screen.getByText('3行')).toBeInTheDocument()
    const attribute = document.querySelector('pre.code-view .hljs-attr')
    expect(attribute?.textContent).toBe('"a"')
  })
})

describe('TarEntryModal - スニッフ', () => {
  it('拡張子が未知でも中身がテキストなら開ける', async () => {
    vi.mocked(api.readHead).mockResolvedValue(previewHeadOf('root:x:0:0'))
    renderEntry('etc/passwd')
    expect(await screen.findByText(/root:x:0:0/)).toBeInTheDocument()
  })

  it('NUL を含むエントリは「プレビュー非対応」', async () => {
    vi.mocked(api.readHead).mockResolvedValue(previewHeadOf(new Uint8Array([0x93, 0x4e, 0x00])))
    renderEntry('feat.npy')
    expect(await screen.findByText(/プレビュー非対応/)).toBeInTheDocument()
  })
})

describe('TarEntryModal - MP4', () => {
  it('MP4エントリを動画プレビューで開く', () => {
    renderEntry('clip.mp4')
    expect(screen.getByTestId('preview-video')).toHaveTextContent('video:clip.mp4')
    expect(api.readHead).not.toHaveBeenCalled()
  })
})

describe('TarEntryModal - URL コピー', () => {
  it('🔗 メニューから Web URL / 生データ URL をコピーできる', async () => {
    // 本文プレビューは関係ないので、fetch を伴わない unknown 種別 (.bin) で開く。
    render(
      <TarEntryModal
        connectionId="c" bucket="b" archiveKey="rec/a.tar"
        entry={{ name: 'audio/u1.bin', size: 7, type: '' }}
        onClose={() => {}}
      />,
    )
    await userEvent.click(screen.getByRole('button', { name: 'URLをコピー' }))
    await userEvent.click(screen.getByRole('menuitem', { name: /Web URLをコピー/ }))
    expect(copyText).toHaveBeenCalledWith(
      `${window.location.origin}/storage/c/b/rec/?preview=rec%2Fa.tar&entry=audio%2Fu1.bin`,
    )

    await userEvent.click(screen.getByRole('button', { name: 'URLをコピー' }))
    await userEvent.click(screen.getByRole('menuitem', { name: /生データURLをコピー/ }))
    // 相対パスのままコピーするとホストが分からず、受け取った側が開けない。
    expect(copyText).toHaveBeenLastCalledWith(
      `${window.location.origin}/api/internal/storage/c/preview/tar-entry?bucket=b&key=a.tar&entry=x`,
    )
  })
})

describe('TarEntryModal - head モード', () => {
  it('本文の取得だけ maxBytes 付き URL を使い、DL / 生データ URL は本体を全部指す', async () => {
    vi.mocked(api.readHead).mockResolvedValue(previewHeadOf('hello'))
    renderEntry('notes.txt')
    await screen.findByText('hello')

    const calls = vi.mocked(api.tarEntryUrl).mock.calls
    // 本文用 (head モード): maxBytes が入る
    expect(calls.some(([input]) => input.maxBytes === 65536)).toBe(true)
    // DL / <img src> / 生データ URL 用: maxBytes なし
    expect(calls.some(([input]) => input.maxBytes === undefined)).toBe(true)
  })
})

describe('TarEntryModal - size なしのエントリ', () => {
  it('name だけでも開ける (permalink で来たエントリはサイズを引けない)', () => {
    render(
      <TarEntryModal connectionId="c" bucket="b" archiveKey="a.tar" entry={{ name: 'ghost.bin' }} onClose={() => {}} />,
    )
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.getByText('ghost.bin')).toBeInTheDocument()
    // サイズ表示 (「7 B」等) は出ない
    expect(screen.queryByText(/^\d+(\.\d+)? [KMG]?B$/)).not.toBeInTheDocument()
  })

  it('size があれば従来どおり表示する', () => {
    render(
      <TarEntryModal connectionId="c" bucket="b" archiveKey="a.tar" entry={{ name: 'x.bin', size: 7, type: '' }} onClose={() => {}} />,
    )
    expect(screen.getByText('7 B')).toBeInTheDocument()
  })
})

describe('TarEntryModal - 📌 ピン留め', () => {
  function PinsSpy() {
    const { pins } = usePinnedPreviews()
    return <output data-testid="count">{pins.length}</output>
  }

  it('opened tar エントリの 📌 を押すとピンに積まれる (key = archiveKey, entryPath = entry.name)', () => {
    render(
      <PinnedPreviewsProvider>
        <TarEntryModal connectionId="c" bucket="b" archiveKey="a.tar" entry={{ name: 'file.bin', size: 7, type: '' }} onClose={() => {}} />
        <PinsSpy />
      </PinnedPreviewsProvider>,
    )
    fireEvent.click(screen.getByRole('button', { name: 'ピン留め' }))
    expect(screen.getByTestId('count').textContent).toBe('1')
  })

  it('留めたあとは「ピン留め済み」になり、フォーカスを残したまま、もう一度は押せない', () => {
    render(
      <PinnedPreviewsProvider>
        <TarEntryModal connectionId="c" bucket="b" archiveKey="a.tar" entry={{ name: 'file.bin', size: 7, type: '' }} onClose={() => {}} />
        <PinsSpy />
      </PinnedPreviewsProvider>,
    )
    const pin = screen.getByRole('button', { name: 'ピン留め' })
    pin.focus()
    fireEvent.click(pin)
    const pinned = screen.getByRole('button', { name: 'ピン留め済み' })
    expect(pinned).toHaveAttribute('aria-disabled', 'true')
    expect(pinned).toHaveFocus()
    fireEvent.click(pinned)
    // ドロワーの帯と同じ「済み」の印。押せないボタンの薄い見た目にしない (preview.css)。
    expect(pinned).toHaveAttribute('data-added', 'true')
    expect(screen.getByTestId('count').textContent).toBe('1')
  })
})

describe('TarEntryModal - 同期プレイヤー', () => {
  function TracksSpy() {
    const { tracks } = usePlayerDeck()
    return <output data-testid="tracks">{tracks.map(track => `${track.key}:${track.entryPath}`).join(',')}</output>
  }

  function renderAudioEntry() {
    render(
      <PlayerDeckProvider>
        <TarEntryModal connectionId="c" bucket="b" archiveKey="a.tar" entry={{ name: './take-01.wav', size: 7, type: 'file' }} onClose={() => {}} />
        <TracksSpy />
      </PlayerDeckProvider>,
    )
  }

  it('音声のエントリは帯のボタンから同期プレイヤーに追加でき、追加したあとは押せない', () => {
    renderAudioEntry()
    fireEvent.click(screen.getByRole('button', { name: '同期プレイヤーに追加' }))
    expect(screen.getByTestId('tracks').textContent).toBe('a.tar:./take-01.wav')
    expect(screen.getByRole('button', { name: '同期プレイヤーに追加済み' })).toHaveAttribute('aria-disabled', 'true')
  })

  it('積んだトラックは、ドロワーの帯と同じ「済み」の印 (data-added) になる', () => {
    renderAudioEntry()
    fireEvent.click(screen.getByRole('button', { name: '同期プレイヤーに追加' }))
    expect(screen.getByRole('button', { name: '同期プレイヤーに追加済み' })).toHaveAttribute('data-added', 'true')
  })

  it('音声でないエントリには同期プレイヤーのボタンを出さない', async () => {
    vi.mocked(api.readHead).mockResolvedValue(previewHeadOf('hello'))
    renderEntry('notes.txt')
    await screen.findByText('hello')
    expect(screen.queryByRole('button', { name: '同期プレイヤーに追加' })).not.toBeInTheDocument()
  })
})

describe('TarEntryModal - 無いエントリ', () => {
  it('エントリが無いときは API の文を出し、ピン留め・URL・ダウンロードを出さない', async () => {
    vi.mocked(api.readHead).mockRejectedValue(new ApiError({
      status: 404,
      code: 'not_found',
      message: 'entry not found: ./missing.txt',
    }))
    renderEntry('./missing.txt')
    expect(await screen.findByText('entry not found: ./missing.txt')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'ピン留め' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'URLをコピー' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /ダウンロード/ })).not.toBeInTheDocument()
  })

  it('404 以外の失敗では、操作の帯を残す', async () => {
    vi.mocked(api.readHead).mockRejectedValue(new Error('サーバーに接続できませんでした。'))
    renderEntry('./notes.txt')
    expect(await screen.findByText('サーバーに接続できませんでした。')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'ピン留め' })).toBeInTheDocument()
  })
})

describe('TarEntryModal - 画像', () => {
  it('画像のエントリは帯に大きさを出し、押すとエントリのダイアログの上に原寸のダイアログを重ねる', async () => {
    URL.createObjectURL = vi.fn(() => 'blob:entry-image')
    URL.revokeObjectURL = vi.fn()
    renderEntry('figures/plot.png')
    expect(await screen.findByText('2.0 KiB')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'ピン留め' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'plot.pngを原寸で見る' }))
    const dialogs = screen.getAllByRole('dialog')
    expect(dialogs).toHaveLength(2)
    expect(within(dialogs[1]!).getByRole('heading', { name: 'plot.png' })).toBeInTheDocument()
  })
})
