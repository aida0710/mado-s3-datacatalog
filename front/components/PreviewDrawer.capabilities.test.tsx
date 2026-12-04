import { render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PreviewDrawer } from './PreviewDrawer'
import { ConnectionContext } from '../lib/connectionContext'
import { connectionWithCapabilities } from '../tests/connectionWithCapabilities'
import type { Capabilities } from '../lib/api/types'

// 中身のプレビューは別テストの領分。ここでは「何が出て何が出ないか」だけ見る。
vi.mock('./PreviewText',    () => ({ PreviewText:    () => <div>text-preview</div> }))
vi.mock('./PreviewImage',   () => ({ PreviewImage:   () => <div>image-preview</div> }))
vi.mock('./PreviewAudio',   () => ({ PreviewAudio:   () => <div>audio-preview</div> }))
vi.mock('./PreviewVideo',   () => ({ PreviewVideo:   () => <div>video-preview</div> }))
vi.mock('./PreviewArchive', () => ({ PreviewArchive: () => <div>archive-preview</div> }))

afterEach(() => vi.restoreAllMocks())

function renderDrawer(caps: Partial<Capabilities>, k = 'a/b.txt') {
  const connection = connectionWithCapabilities('c1', caps)
  return render(
    <ConnectionContext.Provider value={connection}>
      <PreviewDrawer connectionId="c1" bucket="bkt" k={k} onClose={() => {}} />
    </ConnectionContext.Provider>,
  )
}

describe('PreviewDrawer の権限による出し分け', () => {
  it('既定 (全許可) では DL ボタンとプレビュー本体が出る', () => {
    renderDrawer({})
    expect(screen.getByLabelText('b.txt をダウンロード')).toBeInTheDocument()
    expect(screen.getByText('text-preview')).toBeInTheDocument()
  })

  it('ダウンロードが無効なら DL ボタンだけ消える (プレビューは残る)', () => {
    renderDrawer({ download: false })
    expect(screen.queryByLabelText('b.txt をダウンロード')).not.toBeInTheDocument()
    expect(screen.getByText('text-preview')).toBeInTheDocument()
  })

  it('プレビューが無効なら本体を出さず理由を表示する', () => {
    renderDrawer({ preview: false })
    expect(screen.queryByText('text-preview')).not.toBeInTheDocument()
    expect(screen.getByText(/ファイルのプレビュー/)).toBeInTheDocument()
  })

  it('MP4は動画プレビューを表示する', () => {
    renderDrawer({}, 'a/clip.mp4')
    expect(screen.getByText('video-preview')).toBeInTheDocument()
  })

  it('previewが無効ならMP4も開けない', () => {
    renderDrawer({ preview: false }, 'a/clip.mp4')
    expect(screen.queryByText('video-preview')).not.toBeInTheDocument()
    expect(screen.getByText(/ファイルのプレビュー/)).toBeInTheDocument()
  })

  it('圧縮ファイルは preview ではなく archive 権限で開ける', () => {
    renderDrawer({ preview: false }, 'a/shard.tar')
    expect(screen.getByText('archive-preview')).toBeInTheDocument()
  })

  it('プレビューが無効なテキストは、理由だけを出してピン留めも出さない', () => {
    renderDrawer({ preview: false }, 'a/b.json')
    expect(screen.getByText(/ファイルのプレビュー/)).toBeInTheDocument()
    expect(screen.queryByLabelText('ピン留め')).not.toBeInTheDocument()
  })

  it('プレビューが無効でも解析が許された音声は、PreviewAudio を出してピン留めも残す', () => {
    renderDrawer({ preview: false }, 'a/ch1.wav')
    expect(screen.getByText('audio-preview')).toBeInTheDocument()
    expect(screen.queryByText(/ファイルのプレビュー/)).not.toBeInTheDocument()
    expect(screen.getByLabelText('ピン留め')).toBeInTheDocument()
  })

  it('プレビューも解析も無効な音声は、理由だけを出す', () => {
    renderDrawer({ preview: false, audioInfo: false }, 'a/ch1.wav')
    expect(screen.queryByText('audio-preview')).not.toBeInTheDocument()
    expect(screen.getByText(/ファイルのプレビュー/)).toBeInTheDocument()
  })

  it('音声の帯には同期プレイヤーに追加のボタンが出る (テキストには出ない)', () => {
    renderDrawer({}, 'a/ch1.wav')
    expect(screen.getByRole('button', { name: '同期プレイヤーに追加' })).toBeInTheDocument()
  })

  it('テキストの帯には同期プレイヤーに追加のボタンが出ない', () => {
    renderDrawer({}, 'a/b.json')
    expect(screen.queryByRole('button', { name: '同期プレイヤーに追加' })).not.toBeInTheDocument()
  })

  it('再生できない接続の音声には同期プレイヤーに追加のボタンを出さない', () => {
    renderDrawer({ preview: false }, 'a/ch1.wav')
    expect(screen.queryByRole('button', { name: '同期プレイヤーに追加' })).not.toBeInTheDocument()
  })

  it('archive が無効なら圧縮ファイルは開けない', () => {
    renderDrawer({ archive: false }, 'a/shard.tar')
    expect(screen.queryByText('archive-preview')).not.toBeInTheDocument()
    expect(screen.getByText(/圧縮ファイルを開く機能/)).toBeInTheDocument()
  })

  it('接続の情報が無い (context 外) なら既定の全許可で描く', async () => {
    // 実際の遮断は API 側 (403) が担うので、UI は楽観的でよい。
    vi.spyOn(await import('../lib/api/client').then(m => m.api), 'listConnections')
      .mockResolvedValue([])
    render(<PreviewDrawer connectionId="c1" bucket="bkt" k="a/b.txt" onClose={() => {}} />)
    await waitFor(() =>
      expect(screen.getByLabelText('b.txt をダウンロード')).toBeInTheDocument())
  })
})
