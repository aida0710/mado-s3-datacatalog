import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AudioTimeline } from './AudioTimeline'

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
})

describe('AudioTimeline', () => {
  it('時間の目盛りとスペクトログラムの kHz の目盛りを出す', () => {
    render(
      <AudioTimeline
        peaks={[[-1, 1]]}
        spectrogramUrl="/spectrogram.png"
        durationSec={12}
        sampleRate={48000}
        progress={0}
        onSeek={() => {}}
      />,
    )
    for (const label of ['0:00', '0:05', '0:10', '0 kHz', '10 kHz', '20 kHz']) {
      expect(screen.getByText(label)).toBeInTheDocument()
    }
  })

  it('サンプルレートが分からなければ周波数の目盛りを出さない', () => {
    render(
      <AudioTimeline peaks={null} spectrogramUrl="/spectrogram.png" durationSec={12} sampleRate={null} progress={0} />,
    )
    expect(screen.queryByText(/kHz/)).not.toBeInTheDocument()
  })

  it('再生位置の線は波形とスペクトログラムをまたぐ 1 本だけ', () => {
    const { container } = render(
      <AudioTimeline peaks={[[-1, 1]]} spectrogramUrl="/spectrogram.png" durationSec={12} sampleRate={48000} progress={0.5} />,
    )
    expect(container.querySelectorAll('.seek-playhead')).toHaveLength(1)
  })
})
