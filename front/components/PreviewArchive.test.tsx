import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PreviewArchive } from './PreviewArchive'
import { PinnedPreviewsProvider, usePinnedPreviews } from '../lib/pinnedPreviews'

// tarPreview は NDJSON ストリームを内部で組み立てて最終的な TarPreview を
// resolve する関数。ここではストリーミングの中身 (onMode/onEntry/onProgress)
// はテスト対象外なので、完成形をそのまま返すシンプルな mock で十分
// (TarEntryModal.test.tsx と同じ、api/client 丸ごと mock する方針)。
vi.mock('../lib/api/client', () => ({
  api: {
    tarPreview: vi.fn(async () => ({
      entries: [
        { name: 'notes.json', size: 12, type: '' },
        { name: 'track.mp3', size: 99, type: '' },
        { name: 'blob.bin', size: 34, type: '' },
      ],
      truncated: false,
      hasMore: false,
      offset: 0,
      limit: 10,
    })),
    invalidateTarPreview: vi.fn(),
    lastFetched: { tar: vi.fn(() => null) },
    // 本物と同じく **相対パス** を返す。絶対 URL を返すモックだと
    // 「生データ URL のコピーに origin が付いていない」バグを見逃す。
    tarEntryUrl: vi.fn(() => '/api/internal/storage/c/preview/tar-entry?bucket=b&key=a.tar&entry=x'),
    // モーダル本文はスニッフ経由で取得される。
    readHead: vi.fn(async () => previewHeadOf('entry body')),
  },
}))
vi.mock('@mado/design-system/clipboard', () => ({
  copyText: vi.fn(async () => true),
}))

import { copyText } from '@mado/design-system/clipboard'
import { api } from '../lib/api/client'
import { previewHeadOf } from '../tests/previewHead'

afterEach(() => {
  vi.clearAllMocks()
})

function PinsSpy() {
  const { pins } = usePinnedPreviews()
  return <output data-testid="count">{pins.length}</output>
}

// エントリ名のセルから行 (<tr>) を辿り、その行内の ⋯ トリガーを開く。
async function openMenuFor(entryName: string) {
  const nameCell = await screen.findByText(entryName)
  const row = nameCell.closest('tr')
  if (!row) throw new Error(`row not found for ${entryName}`)
  const trigger = within(row).getByRole('button', { name: `${entryName}の操作` })
  await userEvent.click(trigger)
  return row
}

describe('PreviewArchive - 行の ⋯ 操作のメニュー', () => {
  it('音声エントリ (mp3) には同期プレイヤーに追加・ピン留め・ダウンロードが揃う', async () => {
    render(
      <PinnedPreviewsProvider>
        <PreviewArchive connectionId="c" bucket="b" k="a.tar" />
      </PinnedPreviewsProvider>,
    )
    await openMenuFor('track.mp3')
    expect(screen.getByRole('menuitem', { name: '同期プレイヤーに追加' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'ピン留め' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'このエントリをダウンロード' })).toBeInTheDocument()
  })

  it('json エントリにはピン留め・ダウンロードのみ (同期プレイヤーに追加は出ない)', async () => {
    render(
      <PinnedPreviewsProvider>
        <PreviewArchive connectionId="c" bucket="b" k="a.tar" />
      </PinnedPreviewsProvider>,
    )
    await openMenuFor('notes.json')
    expect(screen.getByRole('menuitem', { name: 'ピン留め' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'このエントリをダウンロード' })).toBeInTheDocument()
    expect(screen.queryByRole('menuitem', { name: '同期プレイヤーに追加' })).not.toBeInTheDocument()
  })

  it('unknown 種別 (bin) にもピン留めが出る (同期プレイヤーに追加は音声のみ)', async () => {
    render(
      <PinnedPreviewsProvider>
        <PreviewArchive connectionId="c" bucket="b" k="a.tar" />
      </PinnedPreviewsProvider>,
    )
    await openMenuFor('blob.bin')
    expect(screen.getByRole('menuitem', { name: 'このエントリをダウンロード' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'ピン留め' })).toBeInTheDocument()
    expect(screen.queryByRole('menuitem', { name: '同期プレイヤーに追加' })).not.toBeInTheDocument()
  })

  it('ピン留めを選ぶとピンに積まれる', async () => {
    render(
      <PinnedPreviewsProvider>
        <PreviewArchive connectionId="c" bucket="b" k="a.tar" />
        <PinsSpy />
      </PinnedPreviewsProvider>,
    )
    await openMenuFor('notes.json')
    await userEvent.click(screen.getByRole('menuitem', { name: 'ピン留め' }))
    expect(screen.getByTestId('count').textContent).toBe('1')
  })

  it('⋯ トリガーのクリックではエントリのモーダルは開かない', async () => {
    render(
      <PinnedPreviewsProvider>
        <PreviewArchive connectionId="c" bucket="b" k="a.tar" />
      </PinnedPreviewsProvider>,
    )
    await openMenuFor('notes.json')
    // TarEntryModal は role="dialog" で描画される。行クリックのみで開くはずなので
    // ⋯ トリガーをクリックしただけでは出現しない。
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('Web URL / 生データ URL のコピー項目が並ぶ', async () => {
    render(
      <PinnedPreviewsProvider>
        <PreviewArchive connectionId="c" bucket="b" k="rec/a.tar" />
      </PinnedPreviewsProvider>,
    )
    await openMenuFor('track.mp3')

    await userEvent.click(screen.getByRole('menuitem', { name: /Web URLをコピー/ }))
    // 親ディレクトリのリスト + ?preview=<tar> + &entry=<エントリ> の共有 URL。
    expect(copyText).toHaveBeenCalledWith(
      `${window.location.origin}/storage/c/b/rec/?preview=rec%2Fa.tar&entry=track.mp3`,
    )

    await openMenuFor('track.mp3')
    await userEvent.click(screen.getByRole('menuitem', { name: /生データURLをコピー/ }))
    // 相対パスのままコピーするとホストが分からず、受け取った側が開けない。
    expect(copyText).toHaveBeenLastCalledWith(
      `${window.location.origin}/api/internal/storage/c/preview/tar-entry?bucket=b&key=a.tar&entry=x`,
    )
  })

  it('⋯ トリガーに focus して Enter を押しても行のモーダルは開かない', async () => {
    render(
      <PinnedPreviewsProvider>
        <PreviewArchive connectionId="c" bucket="b" k="a.tar" />
      </PinnedPreviewsProvider>,
    )
    const nameCell = await screen.findByText('notes.json')
    const row = nameCell.closest('tr')
    if (!row) throw new Error('row not found')
    const trigger = within(row).getByRole('button', { name: 'notes.jsonの操作' })
    trigger.focus()
    // 行 (<tr>) の onKeyDown は Enter で setOpenedEntry する。⋯ の keydown が
    // 伝播すると誤ってモーダルが開くので、伝播しないこと (dialog 非出現) を検証。
    await userEvent.keyboard('{Enter}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    // Enter でメニュー自体は開く (native button の click が発火する)。
    expect(screen.getByRole('menuitem', { name: 'このエントリをダウンロード' })).toBeInTheDocument()
  })
})

describe('PreviewArchive - URL 駆動のエントリ開閉 (?entry=)', () => {
  function renderUrlDriven(props: {
    initialEntry?: string | null
    onEntryChange?: (e: string | null) => void
  }) {
    return render(
      <PinnedPreviewsProvider>
        <PreviewArchive connectionId="c" bucket="b" k="a.tar" {...props} />
      </PinnedPreviewsProvider>,
    )
  }

  it('initialEntry のモーダルがマウント時に開く', async () => {
    renderUrlDriven({ initialEntry: 'notes.json', onEntryChange: vi.fn() })
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('notes.json')).toBeInTheDocument()
  })

  it('?entry= が空文字列ならモーダルを開かない (URL の貼り付け損ね)', async () => {
    // URLSearchParams.get('entry') は値なしキーに null ではなく '' を返す。
    // 「無し」として扱わないと、名前が空のモーダルが開き無駄なフェッチまで走る。
    renderUrlDriven({ initialEntry: '', onEntryChange: vi.fn() })
    expect(await screen.findByText('notes.json')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('今のページに載っていないエントリでも名前だけで開ける (permalink の核心)', async () => {
    // ページングされた一覧に 'ghost.bin' は無いが、共有 URL からは直接開ける。
    // 本文は name から自前でフェッチするので size / type は無くてよい。
    renderUrlDriven({ initialEntry: 'deep/ghost.bin', onEntryChange: vi.fn() })
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('deep/ghost.bin')).toBeInTheDocument()
    // サイズは引けないので表示しない (「7 B」のような行が出ない)。
    expect(within(dialog).queryByText(/\d+ B$/)).not.toBeInTheDocument()
  })

  it('行クリックで onEntryChange(name)、✕ で onEntryChange(null) を呼ぶ', async () => {
    const onEntryChange = vi.fn()
    renderUrlDriven({ initialEntry: null, onEntryChange })

    await userEvent.click(await screen.findByText('blob.bin'))
    expect(onEntryChange).toHaveBeenCalledWith('blob.bin')
    // initialEntry が真実源なので、URL が返ってくるまでモーダルは開かない
    // (呼び出し側が ?entry= を push → 再レンダで initialEntry が入る)。
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    onEntryChange.mockClear()
    renderUrlDriven({ initialEntry: 'blob.bin', onEntryChange })
    await userEvent.click(await screen.findByRole('button', { name: 'エントリを閉じる' }))
    expect(onEntryChange).toHaveBeenCalledWith(null)
  })

  it('onEntryChange が無いとき (ピンカード) は initialEntry を無視し、行クリックでローカルに開く', async () => {
    // ピンカードは <Routes> の外に居る。URL の ?entry= に反応してしまうと、
    // 無関係な tar の permalink を開いただけでピン留め済みカードのモーダルが開く。
    renderUrlDriven({ initialEntry: 'notes.json' })
    await screen.findByText('notes.json')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    await userEvent.click(screen.getByText('blob.bin'))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('blob.bin')).toBeInTheDocument()
  })
})

describe('PreviewArchive - ページ送り', () => {
  function page({ names, hasMore, truncated = false, offset = 0 }: {
    names: string[]
    hasMore: boolean
    truncated?: boolean
    offset?: number
  }) {
    return {
      entries: names.map(name => ({ name, size: 1, type: 'file' })),
      truncated,
      hasMore,
      offset,
      limit: 50,
    }
  }

  it('既定では 1 ページに 50 件を読む', async () => {
    render(<PreviewArchive connectionId="c" bucket="b" k="a.tar" />)
    await screen.findByText('notes.json')
    expect(api.tarPreview).toHaveBeenCalledWith(expect.objectContaining({ limit: 50, offset: 0 }))
    expect(screen.getByLabelText('表示件数')).toHaveValue('50')
  })

  it('続きが無いページでは次へを押せず、全体の件数を出す', async () => {
    vi.mocked(api.tarPreview).mockResolvedValueOnce(page({ names: ['a.txt', 'b.txt', 'c.txt'], hasMore: false }))
    render(<PreviewArchive connectionId="c" bucket="b" k="a.tar.xz" />)
    expect(await screen.findByText('1-3 / 全3件')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '次のページへ' })).toHaveAttribute('aria-disabled', 'true')
  })

  it('続きがあるページでは次へを押せ、全体の件数の代わりに続きがあることを出す', async () => {
    vi.mocked(api.tarPreview).mockResolvedValueOnce(page({ names: ['a.txt', 'b.txt'], hasMore: true }))
    render(<PreviewArchive connectionId="c" bucket="b" k="a.tar.xz" />)
    expect(await screen.findByText('1-2 / ページ1（続きあり）')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '次のページへ' })).not.toHaveAttribute('aria-disabled')
  })

  it('次へを Enter で押すと読み込みのあいだ一覧が消えるが、読み終えたら次へのボタンにフォーカスを戻す', async () => {
    vi.mocked(api.tarPreview)
      .mockResolvedValueOnce(page({ names: ['a.txt', 'b.txt'], hasMore: true }))
      .mockResolvedValueOnce(page({ names: ['c.txt'], hasMore: false, offset: 50 }))
    render(<PreviewArchive connectionId="c" bucket="b" k="a.tar.xz" />)
    await screen.findByText('1-2 / ページ1（続きあり）')
    const user = userEvent.setup()
    screen.getByRole('button', { name: '次のページへ' }).focus()
    await user.keyboard('{Enter}')
    expect(await screen.findByText('51-51 / 全51件')).toBeInTheDocument()
    const next = screen.getByRole('button', { name: '次のページへ' })
    expect(next).toHaveFocus()
    expect(next).toHaveAttribute('aria-disabled', 'true')
  })

  it('次へをマウスで押したときは、読み終えてもフォーカスを戻さない (新しいページの下端へ送らない)', async () => {
    vi.mocked(api.tarPreview)
      .mockResolvedValueOnce(page({ names: ['a.txt', 'b.txt'], hasMore: true }))
      .mockResolvedValueOnce(page({ names: ['c.txt'], hasMore: false, offset: 50 }))
    render(<PreviewArchive connectionId="c" bucket="b" k="a.tar.xz" />)
    await screen.findByText('1-2 / ページ1（続きあり）')
    await userEvent.setup().click(screen.getByRole('button', { name: '次のページへ' }))
    expect(await screen.findByText('51-51 / 全51件')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '次のページへ' })).not.toHaveFocus()
  })

  it('バイト上限で止まったページは、続きがあっても次へを押せない', async () => {
    vi.mocked(api.tarPreview).mockResolvedValueOnce(page({ names: ['a.txt'], hasMore: true, truncated: true }))
    render(<PreviewArchive connectionId="c" bucket="b" k="a.tar.xz" />)
    expect(await screen.findByText('1-1 / ページ1（続きあり）')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '次のページへ' })).toHaveAttribute('aria-disabled', 'true')
  })
})

describe('PreviewArchive - 今のページの絞り込みと並べ替え', () => {
  // ファイルの行は押せるよう role="button" にしているので、表の行は要素で拾う。
  const rowNames = () => [...document.querySelectorAll('.preview-archive-table tbody tr')]
    .map(row => row.querySelector('.preview-archive-name')?.textContent)

  it('名前に語を含むエントリだけを出し、合うものが無ければそう伝える', async () => {
    render(<PreviewArchive connectionId="c" bucket="b" k="a.tar" />)
    await screen.findByText('notes.json')
    await userEvent.type(screen.getByRole('searchbox', { name: 'このページを名前で絞り込み' }), 'TRACK')
    expect(rowNames()).toEqual(['track.mp3'])

    await userEvent.clear(screen.getByRole('searchbox', { name: 'このページを名前で絞り込み' }))
    await userEvent.type(screen.getByRole('searchbox', { name: 'このページを名前で絞り込み' }), 'zzz')
    expect(screen.getByText('このページに「zzz」を含むエントリはありません。')).toBeInTheDocument()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
  })

  it('名前の順とサイズの大きい順に並べ替えられる', async () => {
    render(<PreviewArchive connectionId="c" bucket="b" k="a.tar" />)
    await screen.findByText('notes.json')
    expect(rowNames()).toEqual(['notes.json', 'track.mp3', 'blob.bin'])
    await userEvent.selectOptions(screen.getByLabelText('並び順'), '名前')
    expect(rowNames()).toEqual(['blob.bin', 'notes.json', 'track.mp3'])
    await userEvent.selectOptions(screen.getByLabelText('並び順'), 'サイズの大きい順')
    expect(rowNames()).toEqual(['track.mp3', 'blob.bin', 'notes.json'])
  })
})

describe('PreviewArchive - ディレクトリの行', () => {
  it('ディレクトリの行は押せず、⋯ のメニューも出さない', async () => {
    vi.mocked(api.tarPreview).mockResolvedValueOnce({
      entries: [
        { name: './', size: 0, type: 'directory' },
        { name: './a.txt', size: 1, type: 'file' },
      ],
      truncated: false,
      hasMore: false,
      offset: 0,
      limit: 50,
    })
    const onEntryChange = vi.fn()
    render(<PreviewArchive connectionId="c" bucket="b" k="a.tar" onEntryChange={onEntryChange} />)
    const directoryRow = (await screen.findByText('./')).closest('tr')!
    expect(directoryRow).not.toHaveAttribute('role', 'button')
    expect(within(directoryRow).queryByRole('button', { name: /の操作$/ })).not.toBeInTheDocument()
    await userEvent.click(directoryRow)
    expect(onEntryChange).not.toHaveBeenCalled()
  })
})

describe('PreviewArchive - 読み込みの進み具合', () => {
  it('全体の大きさが分かる圧縮の tar では、読んだ量を全体に対する割合で出す', async () => {
    vi.mocked(api.tarPreview).mockImplementationOnce(({ onMode, onEntry, onProgress }) => {
      onMode?.('stream')
      onEntry?.({ name: 'a.txt', size: 1, type: 'file' })
      onProgress?.({ bytes: 12 * 1024 * 1024, totalBytes: 30 * 1024 * 1024 })
      return new Promise(() => {})
    })
    render(<PreviewArchive connectionId="c" bucket="b" k="a.tar.gz" />)
    expect(await screen.findByText('解凍中… · 1件 · 12.0 MiB / 30.0 MiB（40%） · 0.0s')).toBeInTheDocument()
  })

  it('無圧縮の tar では、読んだ量とリクエストの回数を出す', async () => {
    vi.mocked(api.tarPreview).mockImplementationOnce(({ onMode, onProgress }) => {
      onMode?.('range')
      onProgress?.({ bytes: 2048, requests: 3 })
      return new Promise(() => {})
    })
    render(<PreviewArchive connectionId="c" bucket="b" k="a.tar" />)
    expect(await screen.findByText('部分取得中… · 0件 · 2.0 KiB · リクエスト3回 · 0.0s')).toBeInTheDocument()
  })
})
