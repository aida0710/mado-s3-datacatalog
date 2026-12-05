import { CONNECTION_SETTINGS_FIXTURE, PRICING_FIXTURE } from '../lib/api/fixtures'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { Connection } from '../lib/api/types'
import { afterEach, describe, expect, it, vi } from 'vitest'
import ConnectionsPage from './ConnectionsPage'
import { api } from '../lib/api/client'
import { ALL_CAPABILITIES_ON } from '../lib/api/types'
import { SignedInAs } from '../tests/SignedInAs'
import { setLocale } from '../i18n/locale'

vi.mock('../lib/api/client', async importOriginal => {
  const mod = await importOriginal<typeof import('../lib/api/client')>()
  return {
    api: {
      ...mod.api, listConnections: vi.fn(), setDefaultConnection: vi.fn(),
      createConnection: vi.fn(), deleteConnection: vi.fn(),
    },
  }
})

afterEach(() => vi.clearAllMocks())

// R2 の endpoint は空白なしで 60 文字超になる。
const LONG_ENDPOINT = 'https://07d0626c8c662f767b2d07796dc0d087.r2.cloudflarestorage.com'

const connection = {
  id: 'r2', name: 'cloudflare r2', endpoint: LONG_ENDPOINT, region: 'auto',
  accessKeyIdMasked: '20a1…7a30', forcePathStyle: true, listObjectsVersion: 'v2' as const,
  capabilities: ALL_CAPABILITIES_ON,
  createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z', isDefault: false,
  visibility: { mode: 'public' as const, allowedUsers: [] },
  ...CONNECTION_SETTINGS_FIXTURE,
  scanEnabled: true, listCacheTtlSec: 86400,
  pricing: PRICING_FIXTURE,
}

// 画面幅を決めて描く。テストの matchMedia は既定でどのクエリにも一致する (= 狭い画面)。
function setScreenWidth(width: 'wide' | 'narrow') {
  vi.spyOn(window, 'matchMedia').mockImplementation(query => ({
    matches: width === 'narrow', media: query, onchange: null,
    addListener: () => {}, removeListener: () => {},
    addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false,
  }))
}

describe('ConnectionsPage の一覧の表', () => {
  afterEach(() => vi.mocked(window.matchMedia).mockRestore?.())

  it('広い画面では名前・エンドポイント・リージョン・操作を一行に並べる', async () => {
    setScreenWidth('wide')
    vi.mocked(api.listConnections).mockResolvedValue([connection])
    render(<SignedInAs role="admin"><MemoryRouter><ConnectionsPage /></MemoryRouter></SignedInAs>)

    const row = (await screen.findByText('cloudflare r2')).closest('tr') as HTMLElement
    expect(within(row).getByText(LONG_ENDPOINT)).toBeInTheDocument()
    expect(within(row).getByText('auto')).toBeInTheDocument()
    expect(within(row).getByRole('link', { name: '開く' })).toHaveAttribute('href', '/storage/r2/')
    expect(within(row).getByRole('link', { name: '編集' })).toHaveAttribute('href', '/settings/connections/r2')
    expect(within(row).getByRole('button', { name: 'cloudflare r2の操作' })).toHaveAttribute('aria-haspopup', 'menu')
    expect(within(row).queryByRole('button', { name: /デフォルト|削除/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '詳細を表示' })).not.toBeInTheDocument()
  })

  // jsdom はレイアウトを行わないので「実際にはみ出すか」は測れない。ここでは
  // はみ出しを防いでいる指定が消えていないことだけを固定する (実際の幅での確認は
  // スクリーンショットで行う)。
  it('長い endpoint を語中で折り返せるようにしている', async () => {
    setScreenWidth('wide')
    vi.mocked(api.listConnections).mockResolvedValue([connection])
    render(<SignedInAs role="admin"><MemoryRouter><ConnectionsPage /></MemoryRouter></SignedInAs>)

    // 空白を含まない endpoint は、語中で折り返せないと表の幅を押し広げる。
    expect(await screen.findByText(LONG_ENDPOINT)).toHaveClass('break-word')
  })

  it('狭い画面では名前だけを行に残し、エンドポイントと操作は行の下に開く', async () => {
    setScreenWidth('narrow')
    vi.mocked(api.listConnections).mockResolvedValue([connection])
    render(<SignedInAs role="admin"><MemoryRouter><ConnectionsPage /></MemoryRouter></SignedInAs>)

    await screen.findByText('cloudflare r2')
    expect(screen.queryByText(LONG_ENDPOINT)).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: '開く' })).not.toBeInTheDocument()

    const toggle = screen.getByRole('button', { name: '詳細を表示' })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(toggle)

    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(toggle).toHaveAccessibleName('詳細を閉じる')
    expect(screen.getByText(LONG_ENDPOINT)).toHaveClass('break-word')
    expect(screen.getByRole('link', { name: '開く' })).toHaveAttribute('href', '/storage/r2/')
    // 行の詳細の中も、広い画面と同じく開く・編集・「⋯」の並び。
    const details = screen.getByRole('link', { name: '開く' }).closest('.row-actions__buttons') as HTMLElement
    expect([...details.children].map(child => child.textContent || child.querySelector('button')?.getAttribute('aria-label')))
      .toEqual(['開く', '編集', 'cloudflare r2の操作'])
    fireEvent.click(screen.getByRole('button', { name: 'cloudflare r2の操作' }))
    expect(screen.getByRole('menuitem', { name: '削除' })).toBeInTheDocument()

    fireEvent.click(toggle)
    expect(screen.queryByText(LONG_ENDPOINT)).not.toBeInTheDocument()
  })
})

// 接続定義を環境間で持ち運ぶための入出力。
describe('ConnectionsPage インポート / エクスポート', () => {
  const chooseFile = (json: unknown, inputLabel = '接続をインポート') => {
    const input = screen.getByLabelText(inputLabel) as HTMLInputElement
    const file = new File([JSON.stringify(json)], 'x.json', { type: 'application/json' })
    fireEvent.change(input, { target: { files: [file] } })
  }
  const exportEntry = (name: string, keys: { accessKeyId: string; secretAccessKey: string }) => ({
    name, endpoint: 'https://e', region: 'auto', ...keys, forcePathStyle: true, listObjectsVersion: 'v2',
  })
  const WITH_KEYS = { accessKeyId: 'AKIA', secretAccessKey: 'sec' }
  const named = (name: string): Connection => ({ ...connection, id: `id-${name}`, name })

  it('mado のファイルでなければ、取り込み方法を聞かずに知らせる', async () => {
    vi.mocked(api.listConnections).mockResolvedValue([])
    render(<SignedInAs role="admin"><MemoryRouter><ConnectionsPage /></MemoryRouter></SignedInAs>)
    await screen.findByLabelText('接続をインポート')

    chooseFile({ mado: 'tags', tags: [] })
    expect(await screen.findByRole('alert')).toHaveTextContent('エクスポートファイルではありません')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('ファイルを読んだ時点で、追記と置き換えのそれぞれで何件どうなるかを出す', async () => {
    vi.mocked(api.listConnections).mockResolvedValue([named('kept'), named('old-a'), named('old-b')])
    render(<SignedInAs role="admin"><MemoryRouter><ConnectionsPage /></MemoryRouter></SignedInAs>)
    await screen.findByText('kept')

    chooseFile({ mado: 'connections', version: 2, connections: [exportEntry('kept', WITH_KEYS), exportEntry('new', WITH_KEYS)] })
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getAllByText('追加1件 / スキップ1件 / 削除0件')).toHaveLength(1)
    expect(within(dialog).getByText('追加1件 / スキップ1件 / 削除2件')).toBeInTheDocument()
    expect(within(dialog).queryByText(/connection_id/)).not.toBeInTheDocument()
  })

  it('置き換えで消える接続があれば、名前を並べてもう一度確かめてから消す', async () => {
    vi.mocked(api.listConnections).mockResolvedValue([named('kept'), named('old-a')])
    vi.mocked(api.deleteConnection).mockResolvedValue({ ok: true })
    render(<SignedInAs role="admin"><MemoryRouter><ConnectionsPage /></MemoryRouter></SignedInAs>)
    await screen.findByText('kept')

    chooseFile({ mado: 'connections', version: 2, connections: [exportEntry('kept', WITH_KEYS)] })
    fireEvent.click(await screen.findByRole('button', { name: '置き換え（1件を削除）…' }))
    const confirm = await screen.findByRole('dialog', { name: '1件を削除して置き換える' })
    expect(within(confirm).getByText('old-a')).toBeInTheDocument()
    expect(api.deleteConnection).not.toHaveBeenCalled()

    fireEvent.click(within(confirm).getByRole('button', { name: '1件を削除して置き換える' }))
    await waitFor(() => expect(api.deleteConnection).toHaveBeenCalledWith('id-old-a'))
    expect(api.deleteConnection).toHaveBeenCalledTimes(1)
  })

  it('英語の画面では、対象を小文字の複数形で文に入れる', async () => {
    setLocale('en')
    vi.mocked(api.listConnections).mockResolvedValue([named('kept'), named('old-a')])
    render(<SignedInAs role="admin"><MemoryRouter><ConnectionsPage /></MemoryRouter></SignedInAs>)
    await screen.findByText('kept')

    chooseFile({ mado: 'connections', version: 2, connections: [exportEntry('kept', WITH_KEYS)] }, 'Import connections')
    expect(await screen.findByRole('dialog', { name: 'How to import connections' })).toHaveTextContent(
      '— Match the contents of the file. Existing items missing from the file will be deleted. Items present in both')
    fireEvent.click(screen.getByRole('button', { name: 'Replace (delete 1)…' }))
    expect(await screen.findByText('The following connections are not in the file and will be deleted. This cannot be undone.')).toBeInTheDocument()
  })

  // エクスポートは雛形なので鍵が空。そのまま取り込もうとしたら理由を出す
  // (API の min(1) エラーをそのまま見せない)。
  it('鍵が空の項目は、取り込む前と結果の両方で理由を出し、1件も取り込めなければそう書く', async () => {
    vi.mocked(api.listConnections).mockResolvedValue([])
    render(<SignedInAs role="admin"><MemoryRouter><ConnectionsPage /></MemoryRouter></SignedInAs>)
    await screen.findByLabelText('接続をインポート')

    chooseFile({ mado: 'connections', version: 2, connections: [exportEntry('r2', { accessKeyId: '', secretAccessKey: '' })] })
    const dialog = await screen.findByRole('dialog')
    // 取り込めない理由は、追記と置き換えのどちらでも同じなので 1 か所にだけ出す。
    expect(within(dialog).getByText('取り込めないもの1件:')).toBeInTheDocument()
    expect(within(dialog).getByRole('listitem')).toHaveTextContent('r2: アクセスキーとシークレットアクセスキーが未入力です')
    fireEvent.click(within(dialog).getByRole('button', { name: '追記' }))

    expect(await screen.findByText('取り込めませんでした: 追加0件 / スキップ0件 / 失敗1件')).toBeInTheDocument()
    expect(screen.getByRole('listitem')).toHaveTextContent('r2: アクセスキーとシークレットアクセスキーが未入力です')
  })

  it('取り込めない項目が4件以上あっても黙って省かず、残りは「ほか n 件」に畳む', async () => {
    vi.mocked(api.listConnections).mockResolvedValue([])
    render(<SignedInAs role="admin"><MemoryRouter><ConnectionsPage /></MemoryRouter></SignedInAs>)
    await screen.findByLabelText('接続をインポート')

    const names = ['r1', 'r2', 'r3', 'r4', 'r5']
    chooseFile({ mado: 'connections', version: 2, connections: names.map(name => exportEntry(name, { accessKeyId: '', secretAccessKey: '' })) })
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('取り込めないもの5件:')).toBeInTheDocument()
    expect(within(dialog).getAllByRole('listitem').map(item => item.textContent?.split(':')[0])).toEqual(names)
    expect(within(dialog).getByText('ほか2件')).toBeInTheDocument()
  })

  it('鍵を書き足した項目は createConnection で作る', async () => {
    vi.mocked(api.listConnections).mockResolvedValue([])
    vi.mocked(api.createConnection).mockResolvedValue(connection)
    render(<SignedInAs role="admin"><MemoryRouter><ConnectionsPage /></MemoryRouter></SignedInAs>)
    await screen.findByLabelText('接続をインポート')

    chooseFile({ mado: 'connections', version: 2, connections: [exportEntry('r2', WITH_KEYS)] })
    fireEvent.click(await screen.findByRole('button', { name: '追記' }))

    // capabilities を持たないエクスポートは全許可として取り込む。
    await waitFor(() => expect(api.createConnection).toHaveBeenCalledWith({
      name: 'r2', endpoint: 'https://e', region: 'auto',
      accessKeyId: 'AKIA', secretAccessKey: 'sec',
      forcePathStyle: true, listObjectsVersion: 'v2',
      capabilities: ALL_CAPABILITIES_ON,
      visibility: { mode: 'public', allowedUserIds: [] },
    }))
    expect(await screen.findByText('取り込みました: 追加1件 / スキップ0件')).toBeInTheDocument()
  })

  it('結果は閉じられる通知で出し、失敗が多いときは4件目から「ほか n 件」に畳む', async () => {
    vi.mocked(api.listConnections).mockResolvedValue([])
    render(<SignedInAs role="admin"><MemoryRouter><ConnectionsPage /></MemoryRouter></SignedInAs>)
    await screen.findByLabelText('接続をインポート')

    const missingKeys = { accessKeyId: '', secretAccessKey: '' }
    chooseFile({
      mado: 'connections', version: 2,
      connections: ['a', 'b', 'c', 'd', 'e'].map(name => exportEntry(name, missingKeys)),
    })
    fireEvent.click(await screen.findByRole('button', { name: '追記' }))

    expect(await screen.findByText('ほか2件')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '閉じる' }))
    expect(screen.queryByText(/取り込みました/)).not.toBeInTheDocument()
  })
})

describe('ConnectionsPage の保存のあと', () => {
  it('編集から戻ったら、保存した接続を知らせてその行を目立たせる', async () => {
    vi.mocked(api.listConnections).mockResolvedValue([connection])
    render(
      <SignedInAs role="admin">
        <MemoryRouter initialEntries={[{
          pathname: '/settings/connections',
          state: { kind: 'created', connectionId: 'r2', name: 'cloudflare r2' },
        }]}>
          <ConnectionsPage />
        </MemoryRouter>
      </SignedInAs>,
    )

    expect(await screen.findByText('接続「cloudflare r2」を追加しました。')).toBeInTheDocument()
    const row = (await screen.findByText('cloudflare r2', { selector: 'strong' })).closest('tr')
    expect(row).toHaveClass('connection-row--saved')
  })

  it('削除の確認に、一緒に消えるものとエンドポイントを出し、消したら知らせる', async () => {
    setScreenWidth('wide')
    vi.mocked(api.listConnections).mockResolvedValue([{ ...connection, isDefault: true }])
    vi.mocked(api.deleteConnection).mockResolvedValue({ ok: true })
    render(<SignedInAs role="admin"><MemoryRouter><ConnectionsPage /></MemoryRouter></SignedInAs>)
    fireEvent.click(await screen.findByRole('button', { name: 'cloudflare r2の操作' }))
    fireEvent.click(screen.getByRole('menuitem', { name: '削除' }))

    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText(LONG_ENDPOINT)).toBeInTheDocument()
    expect(within(dialog).getByText(/READMEの編集履歴・お気に入り・タグの割り当て・容量の記録も削除され、元に戻せません/)).toBeInTheDocument()
    expect(within(dialog).getByText(/この接続はデフォルトです。/)).toBeInTheDocument()

    fireEvent.click(within(dialog).getByRole('button', { name: '削除' }))
    expect(await screen.findByText('接続「cloudflare r2」を削除しました。')).toBeInTheDocument()
    vi.mocked(window.matchMedia).mockRestore?.()
  })
})
