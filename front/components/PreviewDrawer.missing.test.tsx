import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { PreviewDrawer } from './PreviewDrawer'

// 中身のプレビューが「対象が無い」と知らせてきたときの帯だけを見る。
vi.mock('./PreviewAudio', () => ({
  PreviewAudio: ({ onMissing }: { onMissing?: () => void }) => (
    <button type="button" onClick={onMissing}>report-missing</button>
  ),
}))

describe('PreviewDrawer - 対象が無いファイル', () => {
  it('音声のプレビューが対象無しと知らせてきたら、ピン留めとダウンロードを出さない', () => {
    render(<PreviewDrawer connectionId="c" bucket="b" k="a/gone.wav" onClose={() => {}} />)
    expect(screen.getByLabelText('ピン留め')).toBeInTheDocument()
    expect(screen.getByLabelText('gone.wav をダウンロード')).toBeInTheDocument()

    fireEvent.click(screen.getByText('report-missing'))

    expect(screen.queryByLabelText('ピン留め')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('gone.wav をダウンロード')).not.toBeInTheDocument()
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
