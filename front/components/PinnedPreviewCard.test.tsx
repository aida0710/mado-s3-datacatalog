import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PinnedPreviewCard } from './PinnedPreviewCard'
import { PinnedPreviewsProvider, usePinnedPreviews, type PinnedItem } from '../lib/pinnedPreviews'
import { api } from '../lib/api/client'
import { copyText } from '@mado/design-system/clipboard'
import { ConnectionContext } from '../lib/connectionContext'
import { connectionWithCapabilities } from '../tests/connectionWithCapabilities'
import type { Capabilities } from '../lib/api/types'
import { invalidateCapabilitiesCache } from '../lib/useCapabilities'
import { previewHeadOf } from '../tests/previewHead'
import { setTextToolbarWidth } from '../tests/textToolbarWidth'

vi.mock('@mado/design-system/clipboard', () => ({
  copyText: vi.fn(async () => true),
}))

vi.mock('../lib/api/client', () => ({
  api: {
    downloadUrl: vi.fn(() => 'http://x/dl'),
    textPreviewUrl: vi.fn(() => 'http://x/text'),
    tarEntryUrl: vi.fn(() => 'http://x/entry'),
    imageUrl: vi.fn(() => 'http://x/image'),
    videoUrl: vi.fn(() => 'http://x/video'),
    readHead: vi.fn(async () => previewHeadOf(new Uint8Array(0))),
    // ドックのカードは ConnectionContext の外に居て、接続の許可を一覧から読む。既定では読めない
    // (全許可として描く) ことにし、許可を見るテストだけ一覧を返す。
    listConnections: vi.fn(async () => { throw new Error('接続の一覧は返さない') }),
  },
}))

// PreviewAudio は useAudioSrc / mediaAnalyze を叩くため、カードの分岐テストでは
// 「audio 種別のときにこのコンポーネントが選ばれる」ことだけを軽量に検証する。
vi.mock('./PreviewAudio', () => ({
  PreviewAudio: ({ k, entryPath }: { k: string; entryPath?: string }) => (
    <div data-testid="preview-audio">audio:{k}{entryPath ? `>${entryPath}` : ''}</div>
  ),
}))

vi.mock('./PreviewVideo', () => ({
  PreviewVideo: ({ k, entryPath }: { k: string; entryPath?: string }) => (
    <div data-testid="preview-video">video:{k}{entryPath ? `>${entryPath}` : ''}</div>
  ),
}))

// ImageView は本文を fetch して blob にするので、どの URL と名前で描くかだけを見る。
vi.mock('./ImageView', () => ({
  ImageView: ({ src, name }: { src: string; name: string }) => <div data-testid="image-view">{src} {name}</div>,
}))

afterEach(() => {
  vi.clearAllMocks()
})

function item(overrides: Partial<PinnedItem> = {}): PinnedItem {
  return {
    id: 'c|b|k.txt|',
    connectionId: 'c',
    bucket: 'b',
    key: 'k.txt',
    ...overrides,
  }
}


describe('PinnedPreviewCard - 種別ごとの描き分け', () => {
  it('テキストファイルはテキストプレビューで描く', async () => {
    vi.mocked(api.readHead).mockResolvedValue(previewHeadOf('hello text'))
    render(<PinnedPreviewCard item={item({ key: 'notes/readme.txt' })} />)
    expect(await screen.findByText('hello text')).toBeInTheDocument()
    // ヘッダはパス末尾を表示し、フルパスは title に持つ
    const title = screen.getByTitle('s3://b/notes/readme.txt')
    expect(title).toHaveTextContent('readme.txt')
  })

  it('音声ファイルは PreviewAudio で描く', async () => {
    render(<PinnedPreviewCard item={item({ key: 'ch1.wav' })} />)
    expect(await screen.findByTestId('preview-audio')).toHaveTextContent('audio:ch1.wav')
  })

  it('tar 内の音声は entryPath 付きの PreviewAudio で描く', async () => {
    render(<PinnedPreviewCard item={item({ key: 'shard.tar', entryPath: 'u1.wav', id: 'c|b|shard.tar|u1.wav' })} />)
    expect(await screen.findByTestId('preview-audio')).toHaveTextContent('audio:shard.tar>u1.wav')
  })

  it('MP4 は PreviewVideo で描く', async () => {
    render(<PinnedPreviewCard item={item({ key: 'clip.mp4' })} />)
    expect(await screen.findByTestId('preview-video')).toHaveTextContent('video:clip.mp4')
  })

  it('tar 内の MP4 は entryPath 付きの PreviewVideo で描く', async () => {
    render(<PinnedPreviewCard item={item({
      key: 'shard.tar', entryPath: 'clip.mp4', id: 'c|b|shard.tar|clip.mp4',
    })} />)
    expect(await screen.findByTestId('preview-video')).toHaveTextContent('video:shard.tar>clip.mp4')
  })

  it('tar 内のテキストは軽量な tarEntryText で描く', async () => {
    vi.mocked(api.readHead).mockResolvedValue(previewHeadOf('entry text body'))
    render(<PinnedPreviewCard item={item({
      key: 'shard.tar', entryPath: 'meta.json', id: 'c|b|shard.tar|meta.json',
    })} />)
    expect(await screen.findByText('entry text body')).toBeInTheDocument()
    const title = screen.getByTitle('s3://b/shard.tar › meta.json')
    expect(title).toHaveTextContent('meta.json')
  })

  it('NUL を含むファイルは「プレビュー非対応」になる (拡張子ではなく中身で判定)', async () => {
    vi.mocked(api.readHead).mockResolvedValue(previewHeadOf(new Uint8Array([0x93, 0x4e, 0x00])))
    render(<PinnedPreviewCard item={item({ key: 'weird.xyz' })} />)
    expect(await screen.findByText(/プレビュー非対応/)).toBeInTheDocument()
  })

  // 本文は形式に合わせて色の span に分かれるので、行の文字は pre 全体の textContent で見る。
  const shownText = async (container: HTMLElement) => {
    await waitFor(() => expect(container.querySelector('pre.code-view')).not.toBeNull())
    return container.querySelector('pre.code-view')!.textContent
  }

  it('拡張子が未知でも中身がテキストなら開ける', async () => {
    vi.mocked(api.readHead).mockResolvedValue(previewHeadOf('FROM alpine'))
    const { container } = render(<PinnedPreviewCard item={item({ key: 'Dockerfile' })} />)
    expect(await shownText(container)).toBe('FROM alpine')
  })

  it('Dockerfile は名前から形式を決めて色を付ける', async () => {
    vi.mocked(api.readHead).mockResolvedValue(previewHeadOf('FROM alpine'))
    const { container } = render(<PinnedPreviewCard item={item({ key: 'Dockerfile' })} />)
    await shownText(container)
    expect(container.querySelector('pre.code-view .hljs-keyword')?.textContent).toBe('FROM')
  })

  it('単体テキストファイルのピンは固定高さの枠の pre で表示される', async () => {
    vi.mocked(api.readHead).mockResolvedValue(previewHeadOf('plain body'))
    render(<PinnedPreviewCard item={{ id: 'i1', connectionId: 'c', bucket: 'b', key: 'x.txt' }} />)
    const pre = (await screen.findByText('plain body')).closest('pre')
    expect(pre).toHaveClass('code-view')
    expect(pre?.closest('.pinned-text')).not.toBeNull()
  })

  it('tar エントリのテキストも固定高さの枠の pre で表示される', async () => {
    vi.mocked(api.readHead).mockResolvedValue(previewHeadOf('hello'))
    render(<PinnedPreviewCard item={{ id: 'i2', connectionId: 'c', bucket: 'b', key: 's.tar', entryPath: 'u.txt' }} />)
    const pre = (await screen.findByText('hello')).closest('pre')
    expect(pre).toHaveClass('code-view')
    expect(pre?.closest('.pinned-text')).not.toBeNull()
  })

  // ドロワーと同じ作りにして、先頭だけを読んだことと行数をカードでも分かるようにする。
  it('テキストのカードにも行数を出し、先頭だけ読んだときは全体の大きさと一緒に断る', async () => {
    vi.mocked(api.readHead).mockResolvedValue(previewHeadOf('a\n'.repeat(32768), { truncated: true, totalBytes: 200 * 1024 }))
    render(<PinnedPreviewCard item={item({ key: 'big.log' })} />)
    expect(await screen.findByText('32768行')).toBeInTheDocument()
    expect(screen.getByText(/^先頭.+までを表示しています（全体200\.0 KiB）。$/)).toBeInTheDocument()
  })

  // カードは幅 320px の 1 列で、帯を並べきれない。帯を 1 行に収めるよう文字を見せない (選択欄の名前としては残す)。
  it('幅の狭いテキストのカードでは「表示形式」の文字を読み上げだけに残す', async () => {
    setTextToolbarWidth({ width: 296, naturalWidth: 356 })
    vi.mocked(api.readHead).mockResolvedValue(previewHeadOf('# notes'))
    render(<PinnedPreviewCard item={item({ key: 'notes.md' })} />)
    expect(await screen.findByRole('combobox', { name: '表示形式' })).toBeInTheDocument()
    expect(screen.getByText('表示形式')).toHaveClass('sr-only')
  })

  it('tar 内の画像は、単体の画像と同じ作りで (圧縮を解いた本文を) 描く', async () => {
    render(<PinnedPreviewCard item={item({ key: 's.tar', entryPath: 'img/a.png', id: 'c|b|s.tar|img/a.png' })} />)
    expect(await screen.findByTestId('image-view')).toHaveTextContent('http://x/entry img/a.png')
    expect(vi.mocked(api.tarEntryUrl).mock.calls.at(-1)?.[0]).not.toHaveProperty('maxBytes')
  })

  it('単体 .json のピンは minify されていてもプリティプリントされる', async () => {
    vi.mocked(api.readHead).mockResolvedValue(previewHeadOf('{"a":1,"b":2}'))
    const { container } = render(
      <PinnedPreviewCard item={{ id: 'j1', connectionId: 'c', bucket: 'b', key: 'x.json' }} />,
    )
    expect(await shownText(container)).toBe('{\n  "a": 1,\n  "b": 2\n}')
  })

  it('tar エントリの .json もプリティプリントされる', async () => {
    vi.mocked(api.readHead).mockResolvedValue(previewHeadOf('{"x":true}'))
    const { container } = render(
      <PinnedPreviewCard item={{ id: 'j2', connectionId: 'c', bucket: 'b', key: 's.tar', entryPath: 'meta.json' }} />,
    )
    expect(await shownText(container)).toBe('{\n  "x": true\n}')
  })

  it('不正な JSON の .json はそのまま表示される (整形は try/catch でフォールバック)', async () => {
    vi.mocked(api.readHead).mockResolvedValue(previewHeadOf('{oops not json'))
    const { container } = render(
      <PinnedPreviewCard item={{ id: 'j3', connectionId: 'c', bucket: 'b', key: 'bad.json' }} />,
    )
    expect(await shownText(container)).toBe('{oops not json')
  })

  it('.jsonl は1行1値なので整形せずそのまま表示される', async () => {
    vi.mocked(api.readHead).mockResolvedValue(previewHeadOf('{"a":1}\n{"b":2}'))
    const { container } = render(
      <PinnedPreviewCard item={{ id: 'j4', connectionId: 'c', bucket: 'b', key: 'data.jsonl' }} />,
    )
    expect(await shownText(container)).toBe('{"a":1}\n{"b":2}')
  })
})

describe('PinnedPreviewCard - 接続の権限', () => {
  function renderWithCapabilities(capabilities: Partial<Capabilities>, pinned: PinnedItem) {
    const connection = connectionWithCapabilities('c', capabilities)
    return render(
      <ConnectionContext.Provider value={connection}>
        <PinnedPreviewCard item={pinned} />
      </ConnectionContext.Provider>,
    )
  }

  it('プレビューが無効な接続のテキストは、取得せずにドロワーと同じ理由を出す', () => {
    renderWithCapabilities({ preview: false }, item({ key: 'meta.json' }))
    expect(screen.getByText(/この接続ではファイルのプレビューが無効です/)).toBeInTheDocument()
    expect(api.readHead).not.toHaveBeenCalled()
  })

  it('プレビューが無効でも解析が許された音声は PreviewAudio で描く (再生の可否は PreviewAudio が出す)', () => {
    renderWithCapabilities({ preview: false }, item({ key: 'ch1.wav' }))
    expect(screen.getByTestId('preview-audio')).toHaveTextContent('audio:ch1.wav')
  })

  it('tar の中のエントリは archive の権限で出し分ける', () => {
    renderWithCapabilities({ archive: false }, item({ key: 's.tar', entryPath: 'meta.json', id: 'c|b|s.tar|meta.json' }))
    expect(screen.getByText(/圧縮ファイルを開く機能が無効です/)).toBeInTheDocument()
  })
})

describe('PinnedPreviewCard - ドックでの接続の許可', () => {
  afterEach(() => invalidateCapabilitiesCache())

  it('接続の許可を読み終えるまでは中身を取りに行かず、読んだら許可どおりに出し分ける', async () => {
    vi.mocked(api.listConnections).mockResolvedValueOnce([
      connectionWithCapabilities('c', { preview: false, audioInfo: false }),
    ])
    render(<PinnedPreviewCard item={item({ key: 'ch1.wav' })} />)
    expect(screen.getByText('読み込み中…')).toBeInTheDocument()
    expect(screen.queryByTestId('preview-audio')).toBeNull()
    expect(screen.queryByRole('link', { name: /ダウンロード/ })).toBeNull()
    expect(await screen.findByText(/この接続ではファイルのプレビューが無効です/)).toBeInTheDocument()
    expect(screen.queryByTestId('preview-audio')).toBeNull()
  })

  it('一度読んだ接続の許可は、次のカードの最初の描画から使う', async () => {
    vi.mocked(api.listConnections).mockResolvedValueOnce([connectionWithCapabilities('c', {})])
    const { unmount } = render(<PinnedPreviewCard item={item({ key: 'ch1.wav' })} />)
    await screen.findByTestId('preview-audio')
    unmount()
    render(<PinnedPreviewCard item={item({ key: 'ch2.wav', id: 'c|b|ch2.wav|' })} />)
    expect(screen.getByTestId('preview-audio')).toHaveTextContent('audio:ch2.wav')
  })
})

describe('PinnedPreviewCard - head モード', () => {
  it('tar エントリのテキスト取得は maxBytes 付き URL を使う (100MB を解凍させない)', async () => {
    vi.mocked(api.readHead).mockResolvedValue(previewHeadOf('body'))
    render(<PinnedPreviewCard item={item({ key: 's.tar', entryPath: 'x.bin', id: 'c|b|s.tar|x.bin' })} />)
    await screen.findByText('body')
    const calls = vi.mocked(api.tarEntryUrl).mock.calls
    expect(calls.some(([input]) => input.maxBytes === 65536)).toBe(true)
  })
})

describe('PinnedPreviewCard - パスのコピー', () => {
  it('ファイル名をクリックするとバケットからのフルパスがコピーされる (画面は basename しか出せない)', async () => {
    render(<PinnedPreviewCard item={item({
      key: 'rec/shard.tar', entryPath: 'audio/u1.wav', id: 'c|b|rec/shard.tar|audio/u1.wav',
    })} />)
    const label = screen.getByTitle('s3://b/rec/shard.tar › audio/u1.wav')
    expect(label).toHaveTextContent('u1.wav')
    fireEvent.click(label)
    expect(copyText).toHaveBeenCalledWith('s3://b/rec/shard.tar › audio/u1.wav')
    await waitFor(() => expect(label).toHaveTextContent('コピーしました'))
  })

  it('単体ファイルは s3://バケット/キーをコピーする', () => {
    render(<PinnedPreviewCard item={item({ key: 'notes/readme.txt' })} />)
    fireEvent.click(screen.getByTitle('s3://b/notes/readme.txt'))
    expect(copyText).toHaveBeenCalledWith('s3://b/notes/readme.txt')
  })

  it('接続名はホバーの説明とファイル名の下の行に出し、コピーには混ぜない', () => {
    const pinned = item({ key: 'notes/readme.txt' })
    render(<PinnedPreviewCard
      item={pinned}
      context={{
        connectionName: 'Example storage',
        segments: [{ text: 'Example storage', differs: true }, { text: 'b', differs: false }, { text: 'notes', differs: false }],
      }}
    />)
    const label = screen.getByRole('button', { name: 'パスをコピー: s3://b/notes/readme.txt' })
    expect(label).toHaveAttribute('title', 'Example storage\ns3://b/notes/readme.txt')
    fireEvent.click(label)
    expect(copyText).toHaveBeenCalledWith('s3://b/notes/readme.txt')
    expect(screen.getByText('Example storage', { selector: 'strong' })).toBeInTheDocument()
    expect(screen.getByText(/\/ b \/ notes/)).toBeInTheDocument()
  })
})

describe('PinnedPreviewCard - remove', () => {
  it('✕ を押すとその id で removePin を呼ぶ', () => {
    function Harness() {
      const { pins, addPin, removePin } = usePinnedPreviews()
      return (
        <div>
          <button onClick={() => addPin({ connectionId: 'c', bucket: 'b', key: 'a.txt' })}>add</button>
          {pins.map(p => <PinnedPreviewCard key={p.id} item={p} />)}
          <output data-testid="count">{pins.length}</output>
          {/* removePin を直接検証するためのスパイは使わず、実際に外れることで確認 */}
          <button onClick={() => pins[0] && removePin(pins[0].id)} hidden>noop</button>
        </div>
      )
    }
    render(<PinnedPreviewsProvider><Harness /></PinnedPreviewsProvider>)
    fireEvent.click(screen.getByText('add'))
    expect(screen.getByTestId('count').textContent).toBe('1')
    fireEvent.click(screen.getByRole('button', { name: /ピン留めを解除/ }))
    expect(screen.getByTestId('count').textContent).toBe('0')
  })
})
