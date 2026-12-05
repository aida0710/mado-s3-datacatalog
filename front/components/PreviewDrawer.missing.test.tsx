import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { PreviewDrawer } from './PreviewDrawer'

// 中身のプレビューが「対象が無い」と知らせてきたときの帯だけを見る。
vi.mock('./PreviewAudio', () => ({
  PreviewAudio: ({ onMissing }: { onMissing?: () => void }) => (
    <button type="button" onClick={onMissing}>report-missing</button>
  ),
}))
vi.mock('./PreviewText', () => ({
  PreviewText: ({ onMissing }: { onMissing?: () => void }) => (
    <button type="button" onClick={onMissing}>report-missing</button>
  ),
}))
vi.mock('./PreviewImage', () => ({
  PreviewImage: ({ onMissing }: { onMissing?: () => void }) => (
    <button type="button" onClick={onMissing}>report-missing</button>
  ),
}))
vi.mock('./PreviewVideo', () => ({
  PreviewVideo: ({ onMissing }: { onMissing?: () => void }) => (
    <button type="button" onClick={onMissing}>report-missing</button>
  ),
}))

describe('PreviewDrawer - 対象が無いファイル', () => {
  it.each([
    ['音声', 'gone.wav'],
    ['テキスト', 'gone.txt'],
    ['画像', 'gone.png'],
    ['動画', 'gone.mp4'],
  ])('%sのプレビューが対象無しと知らせてきたら、ピン留めとダウンロードを出さない', (_kind, name) => {
    render(<PreviewDrawer connectionId="c" bucket="b" k={`a/${name}`} onClose={() => {}} />)
    expect(screen.getByLabelText('ピン留め')).toBeInTheDocument()
    expect(screen.getByLabelText(`${name} をダウンロード`)).toBeInTheDocument()

    fireEvent.click(screen.getByText('report-missing'))

    expect(screen.queryByLabelText('ピン留め')).not.toBeInTheDocument()
    expect(screen.queryByLabelText(`${name} をダウンロード`)).not.toBeInTheDocument()
    expect(screen.getByLabelText('プレビューを閉じる')).toBeInTheDocument()
  })

  it('別のファイルに切り替えたら、ピン留めとダウンロードが戻る', () => {
    const { rerender } = render(<PreviewDrawer connectionId="c" bucket="b" k="a/gone.wav" onClose={() => {}} />)
    fireEvent.click(screen.getByText('report-missing'))
    rerender(<PreviewDrawer connectionId="c" bucket="b" k="a/other.wav" onClose={() => {}} />)
    expect(screen.getByLabelText('ピン留め')).toBeInTheDocument()
    expect(screen.getByLabelText('other.wav をダウンロード')).toBeInTheDocument()
  })
})
