import { CONNECTION_SETTINGS_FIXTURE, PRICING_FIXTURE } from '../lib/api/fixtures'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ConnectionForm } from './ConnectionForm'
import { ALL_CAPABILITIES_ON } from '../lib/api/types'
import type { Connection } from '../lib/api/types'
import { api } from '../lib/api/client'

const connection: Connection = {
  id: 'c1', name: 'primary', endpoint: 'https://s3.example.com/', region: 'auto',
  accessKeyIdMasked: 'AKIA…2345', forcePathStyle: true, listObjectsVersion: 'v2',
  capabilities: ALL_CAPABILITIES_ON,
  ...CONNECTION_SETTINGS_FIXTURE,
  scanEnabled: true,
  listCacheTtlSec: 86400,
  pricing: PRICING_FIXTURE,
  createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z', isDefault: false,
  visibility: { mode: 'public', allowedUsers: [] },
}

afterEach(() => vi.restoreAllMocks())

/** 新しい接続の必須の欄を埋める。保存の前の接続の確認は、つながったことにしておく。 */
async function fillRequiredFields() {
  vi.spyOn(api, 'checkConnection').mockResolvedValue({ ok: true, bucketCount: 1 })
  await userEvent.type(screen.getByRole('textbox', { name: '名前' }), 'new')
  await userEvent.type(screen.getByRole('textbox', { name: 'エンドポイント' }), 'https://s3.example.com')
  await userEvent.type(screen.getByRole('textbox', { name: 'アクセスキー ID' }), 'AKIAEXAMPLE12345')
  await userEvent.type(screen.getByLabelText(/^シークレットアクセスキー/), 'secret-value')
}

describe('ConnectionForm の権限トグル', () => {
  it('新規作成では全許可で送る', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined)
    render(<ConnectionForm mode={{ kind: 'create', onSubmit }} onClose={() => {}} />)

    await fillRequiredFields()
    await userEvent.click(screen.getByRole('button', { name: '保存' }))
    await waitFor(() => expect(onSubmit).toHaveBeenCalled())
    expect(onSubmit).toHaveBeenNthCalledWith(1, expect.objectContaining({ capabilities: ALL_CAPABILITIES_ON }))
  })

  it('一覧を切ると、その下の操作もチェックを外して選べなくし、理由を出す', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined)
    render(<ConnectionForm mode={{ kind: 'edit', current: connection, onSubmit }} onClose={() => {}} />)

    await userEvent.click(screen.getByRole('checkbox', { name: 'バケット / オブジェクトの一覧' }))
    const download = screen.getByRole('checkbox', { name: 'ファイルのダウンロード' })
    expect(download).toBeDisabled()
    expect(download).not.toBeChecked()
    expect(screen.getByRole('checkbox', { name: 'スペクトログラムの表示' })).not.toBeChecked()
    expect(screen.getAllByText('「バケット / オブジェクトの一覧」がオフのため使えません。').length).toBeGreaterThan(0)

    await userEvent.click(screen.getByRole('button', { name: '保存' }))
    await waitFor(() => expect(onSubmit).toHaveBeenCalled())
    // 見えているとおりに保存する (一覧が無いのにプレビューだけ通る状態を API に残さない)。
    expect(onSubmit).toHaveBeenNthCalledWith(1, {
      capabilities: {
        list: false, preview: false, download: false, archive: false,
        audioInfo: false, audioSpectrogram: false, readmeRead: false, readmeWrite: false,
      },
    })
  })

  it('一覧を切って戻すと、その下の操作は元の選択に戻る', async () => {
    const restricted: Connection = { ...connection, capabilities: { ...ALL_CAPABILITIES_ON, download: false } }
    render(<ConnectionForm mode={{ kind: 'edit', current: restricted, onSubmit: vi.fn() }} onClose={() => {}} />)

    const list = screen.getByRole('checkbox', { name: 'バケット / オブジェクトの一覧' })
    await userEvent.click(list)
    await userEvent.click(list)
    expect(screen.getByRole('checkbox', { name: 'ファイルのダウンロード' })).not.toBeChecked()
    expect(screen.getByRole('checkbox', { name: 'ファイルのプレビュー (テキスト / 画像 / 音声 / 動画)' })).toBeChecked()
  })

  it('編集では変えたトグルだけを差分で送る', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined)
    render(<ConnectionForm mode={{ kind: 'edit', current: connection, onSubmit }} onClose={() => {}} />)

    await userEvent.click(screen.getByRole('checkbox', { name: 'ファイルのダウンロード' }))
    await userEvent.click(screen.getByRole('button', { name: '保存' }))

    await waitFor(() => expect(onSubmit).toHaveBeenCalled())
    expect(onSubmit).toHaveBeenNthCalledWith(1, { capabilities: { download: false } })
  })

  it('README 読み込みを切ると編集も一緒に落ちて操作できなくなる', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined)
    render(<ConnectionForm mode={{ kind: 'edit', current: connection, onSubmit }} onClose={() => {}} />)

    const write = screen.getByRole('checkbox', { name: 'README の編集' })
    expect(write).not.toBeDisabled()

    await userEvent.click(screen.getByRole('checkbox', { name: 'README の読み込み' }))
    expect(write).toBeDisabled()
    expect(write).not.toBeChecked()

    await userEvent.click(screen.getByRole('button', { name: '保存' }))
    await waitFor(() => expect(onSubmit).toHaveBeenCalled())
    // API 側の「編集には読み込みが必要」(400) を踏まない組み合わせで送る。
    expect(onSubmit).toHaveBeenNthCalledWith(1, {
      capabilities: { readmeRead: false, readmeWrite: false },
    })
  })

  it('制限のある接続を開くと外したトグルが反映されている', () => {
    const restricted: Connection = {
      ...connection, capabilities: { ...ALL_CAPABILITIES_ON, download: false, archive: false },
    }
    render(
      <ConnectionForm
        mode={{ kind: 'edit', current: restricted, onSubmit: vi.fn() }}
        onClose={() => {}}
      />,
    )
    expect(screen.getByRole('checkbox', { name: 'ファイルのダウンロード' })).not.toBeChecked()
    expect(screen.getByRole('checkbox', { name: '圧縮ファイル (tar / tar.gz / tar.xz) を開く' })).not.toBeChecked()
    expect(screen.getByRole('checkbox', { name: 'バケット / オブジェクトの一覧' })).toBeChecked()
  })

  it('ホワイトリストで選んだユーザーIDだけを送る', async () => {
    vi.spyOn(api, 'listConnectionAccessUsers').mockResolvedValue({
      users: [{
        id: '11111111-1111-4111-8111-111111111111',
        displayName: '許可ユーザー', username: null, email: 'allowed@example.com', status: 'active',
      }],
    })
    const onSubmit = vi.fn().mockResolvedValue(undefined)
    render(<ConnectionForm mode={{ kind: 'edit', current: connection, onSubmit }} onClose={() => {}} />)

    await userEvent.click(screen.getByRole('radio', { name: 'ホワイトリスト' }))
    await userEvent.click(await screen.findByRole('checkbox', { name: '許可ユーザーを許可' }))
    await userEvent.click(screen.getByRole('button', { name: '保存' }))

    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith({
      visibility: {
        mode: 'whitelist',
        allowedUserIds: ['11111111-1111-4111-8111-111111111111'],
      },
    }))
  })

  it('容量の周期をconnection設定として保存する', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined)
    render(<ConnectionForm mode={{ kind: 'edit', current: connection, onSubmit }} onClose={() => {}} />)

    const interval = screen.getByRole('combobox', { name: '容量の計測周期' })
    expect(interval).toBeDisabled()
    await userEvent.click(screen.getByRole('checkbox', { name: '全バケットの容量を定期計測する' }))
    await userEvent.selectOptions(interval, '43200')
    await userEvent.click(screen.getByRole('button', { name: '保存' }))

    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith({
      capacityTracking: { enabled: true, intervalSeconds: 43200 },
    }))
  })

  it('走査ページサイズをconnection設定として保存する', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined)
    render(<ConnectionForm mode={{ kind: 'edit', current: connection, onSubmit }} onClose={() => {}} />)

    const pageSize = screen.getByRole('combobox', { name: '走査のページサイズ' })
    expect(pageSize).toHaveValue('1000')
    await userEvent.selectOptions(pageSize, '100')
    await userEvent.click(screen.getByRole('button', { name: '保存' }))

    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith({ scanPageSize: 100 }))
  })

  it('メトリクス集計を無効にすると定期計測と周期をグレーアウトする', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined)
    const tracked: Connection = {
      ...connection, capacityTracking: { enabled: true, intervalSeconds: 86400 },
    }
    render(<ConnectionForm mode={{ kind: 'edit', current: tracked, onSubmit }} onClose={() => {}} />)

    const allow = screen.getByRole('checkbox', { name: 'バケットのメトリクス集計を許可する' })
    expect(allow).toBeChecked()
    await userEvent.click(allow)
    expect(screen.getByRole('checkbox', { name: '全バケットの容量を定期計測する' })).toBeDisabled()
    expect(screen.getByRole('combobox', { name: '容量の計測周期' })).toBeDisabled()

    await userEvent.click(screen.getByRole('button', { name: '保存' }))
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith({
      capacityMetricsEnabled: false,
      capacityTracking: { enabled: false, intervalSeconds: 86400 },
    }))
  })

  it('走査を無効にすると容量の定期計測も無効にする', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined)
    const tracked: Connection = {
      ...connection, capacityTracking: { enabled: true, intervalSeconds: 86400 },
    }
    render(<ConnectionForm mode={{ kind: 'edit', current: tracked, onSubmit }} onClose={() => {}} />)

    await userEvent.click(screen.getByRole('checkbox', { name: '配下の走査を許可する' }))
    expect(screen.getByRole('checkbox', { name: 'バケットのメトリクス集計を許可する' })).not.toBeChecked()
    expect(screen.getByRole('checkbox', { name: '全バケットの容量を定期計測する' })).not.toBeChecked()
    await userEvent.click(screen.getByRole('button', { name: '保存' }))
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith({
      scanEnabled: false,
      capacityMetricsEnabled: false,
      capacityTracking: { enabled: false, intervalSeconds: 86400 },
    }))
  })

  it('走査を切って戻すと、計測と定期計測は元の選択に戻る', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined)
    const tracked: Connection = {
      ...connection, capacityTracking: { enabled: true, intervalSeconds: 86400 },
    }
    render(<ConnectionForm mode={{ kind: 'edit', current: tracked, onSubmit }} onClose={() => {}} />)

    const scan = screen.getByRole('checkbox', { name: '配下の走査を許可する' })
    await userEvent.click(scan)
    await userEvent.click(scan)
    expect(screen.getByRole('checkbox', { name: 'バケットのメトリクス集計を許可する' })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: '全バケットの容量を定期計測する' })).toBeChecked()
    await userEvent.click(screen.getByRole('button', { name: '保存' }))
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith({}))
  })
})

describe('ConnectionForm の新しい接続の設定', () => {
  it('走査・計測・一覧キャッシュを、編集と同じ項目で選んで作成で送る', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined)
    render(<ConnectionForm mode={{ kind: 'create', onSubmit }} onClose={() => {}} />)

    await fillRequiredFields()
    await userEvent.selectOptions(screen.getByRole('combobox', { name: '走査のページサイズ' }), '250')
    await userEvent.click(screen.getByRole('checkbox', { name: '全バケットの容量を定期計測する' }))
    const ttl = screen.getByRole('spinbutton', { name: '一覧キャッシュの保持秒数' })
    await userEvent.clear(ttl)
    await userEvent.type(ttl, '600')
    await userEvent.click(screen.getByRole('button', { name: '保存' }))

    await waitFor(() => expect(onSubmit).toHaveBeenCalled())
    expect(onSubmit).toHaveBeenNthCalledWith(1, expect.objectContaining({
      scanPageSize: 250,
      listCacheTtlSec: 600,
      capacityTracking: { enabled: true, intervalSeconds: 86400 },
    }))
  })

  it('走査を切った新しい接続は、走査も計測も切って作る', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined)
    render(<ConnectionForm mode={{ kind: 'create', onSubmit }} onClose={() => {}} />)

    await fillRequiredFields()
    await userEvent.click(screen.getByRole('checkbox', { name: '配下の走査を許可する' }))
    await userEvent.click(screen.getByRole('button', { name: '保存' }))

    await waitFor(() => expect(onSubmit).toHaveBeenCalled())
    expect(onSubmit).toHaveBeenNthCalledWith(1, expect.objectContaining({ scanEnabled: false, capacityMetricsEnabled: false }))
  })
})
