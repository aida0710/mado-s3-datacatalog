import { Pause, Play, Square } from 'lucide-react'
import { formatPlaybackTime } from '../lib/playbackTime'
import { useLocale } from '../i18n/useLocale'
import { translate } from '../i18n/translate'

interface Props {
  playing: boolean
  masterTime: number
  durationSec: number
  onPlay: () => void
  onPause: () => void
  onStop: () => void
  /** 渡したときだけ位置のスライダーを出す。畳んだ見出しでは場所が無いので出さない。 */
  onSeek?: (seconds: number) => void
}

/**
 * 同期プレイヤーの全トラックをまとめて動かす操作: 再生・一時停止、停止、時刻、位置のスライダー。
 * 広げたときはトラックの下に、畳んだときは見出しに出し、畳んでも止められるようにする。
 */
export function DeckTransport({ playing, masterTime, durationSec, onPlay, onPause, onStop, onSeek }: Props) {
  useLocale()
  return (
    <div className="deck-transport">
      {playing ? (
        <button type="button" className="button small" aria-label={translate('playerDeck.pause')} title={translate('playerDeck.pause')} onClick={onPause}>
          <Pause size={14} aria-hidden="true" />
        </button>
      ) : (
        <button type="button" className="button small" aria-label={translate('playerDeck.playAll')} title={translate('playerDeck.playAll')} onClick={onPlay}>
          <Play size={14} aria-hidden="true" />
        </button>
      )}
      <button type="button" className="button small" aria-label={translate('playerDeck.stop')} title={translate('playerDeck.stop')} onClick={onStop}>
        <Square size={14} aria-hidden="true" />
      </button>
      <span className="deck-time muted mono">{formatPlaybackTime(masterTime)} / {formatPlaybackTime(durationSec)}</span>
      {onSeek && (
        <input
          type="range"
          className="deck-seek"
          min={0}
          max={durationSec || 0}
          step={0.1}
          value={masterTime}
          aria-label={translate('playerDeck.seekAllTracks')}
          onChange={e => onSeek(Number(e.target.value))}
        />
      )}
    </div>
  )
}
