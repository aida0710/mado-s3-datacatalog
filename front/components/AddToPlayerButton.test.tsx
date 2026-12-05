import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { AddToPlayerButton } from './AddToPlayerButton'
import { PlayerDeckProvider, usePlayerDeck } from '../lib/playerDeck'

function TrackNames() {
  const { tracks } = usePlayerDeck()
  return <output data-testid="tracks">{tracks.map(track => track.label).join(',')}</output>
}

describe('AddToPlayerButton', () => {
  it('押すと同期プレイヤーにファイル名のトラックが積まれ、積んだ後は押せない「追加済み」になる', () => {
    render(
      <PlayerDeckProvider>
        <AddToPlayerButton target={{ connectionId: 'c', bucket: 'b', key: 'samples/original.wav' }} />
        <TrackNames />
      </PlayerDeckProvider>,
    )
    fireEvent.click(screen.getByRole('button', { name: '同期プレイヤーに追加' }))
    expect(screen.getByTestId('tracks')).toHaveTextContent('original.wav')
    expect(screen.getByRole('button', { name: '同期プレイヤーに追加済み' })).toHaveAttribute('aria-disabled', 'true')
  })

  it('キーボードで押したあとも、「追加済み」のボタンにフォーカスが残り、もう一度押しても積まない', async () => {
    const user = userEvent.setup()
    render(
      <PlayerDeckProvider>
        <AddToPlayerButton target={{ connectionId: 'c', bucket: 'b', key: 'samples/original.wav' }} />
        <TrackNames />
      </PlayerDeckProvider>,
    )
    screen.getByRole('button', { name: '同期プレイヤーに追加' }).focus()
    await user.keyboard('{Enter}')
    const added = screen.getByRole('button', { name: '同期プレイヤーに追加済み' })
    expect(added).toHaveFocus()
    expect(added).not.toBeDisabled()
    await user.keyboard('{Enter}')
    expect(screen.getByTestId('tracks')).toHaveTextContent(/^original\.wav$/)
  })

  it('同じファイルでも tar の中のエントリは別のトラックとして扱う', () => {
    render(
      <PlayerDeckProvider>
        <AddToPlayerButton target={{ connectionId: 'c', bucket: 'b', key: 'shard.tar', entryPath: 'audio/u1.wav' }} />
        <AddToPlayerButton target={{ connectionId: 'c', bucket: 'b', key: 'shard.tar' }} />
        <TrackNames />
      </PlayerDeckProvider>,
    )
    fireEvent.click(screen.getAllByRole('button', { name: '同期プレイヤーに追加' })[0]!)
    expect(screen.getByTestId('tracks')).toHaveTextContent('u1.wav')
    expect(screen.getByRole('button', { name: '同期プレイヤーに追加' })).not.toHaveAttribute('aria-disabled')
  })
})
