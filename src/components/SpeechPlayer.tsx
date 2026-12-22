import {
  Gauge,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Square
} from 'lucide-react'
import type { SpeechSentence } from '../lib/speech'
import type { SpeechStatus } from '../hooks/useSpeech'

interface SpeechPlayerProps {
  queue: SpeechSentence[]
  status: SpeechStatus
  activeIndex: number
  rate: number
  voiceName?: string
  onPlay: () => void
  onPause: () => void
  onStop: () => void
  onPrevious: () => void
  onNext: () => void
  onRateChange: (rate: number) => void
}

export function SpeechPlayer({
  queue,
  status,
  activeIndex,
  rate,
  voiceName,
  onPlay,
  onPause,
  onStop,
  onPrevious,
  onNext,
  onRateChange
}: SpeechPlayerProps) {
  if (status === 'idle' && activeIndex < 0) return null

  return (
    <section className="speech-player" aria-label="语音朗读控制">
      <div className="speech-player__progress">
        <span
          style={{
            width: `${queue.length ? ((Math.max(0, activeIndex) + 1) / queue.length) * 100 : 0}%`
          }}
        />
      </div>
      <div className="speech-player__main">
        <button type="button" className="player-button" onClick={onPrevious} aria-label="上一句">
          <SkipBack size={19} />
        </button>
        <button
          type="button"
          className="player-button player-button--primary"
          onClick={status === 'playing' ? onPause : onPlay}
          aria-label={status === 'playing' ? '暂停朗读' : '继续朗读'}
        >
          {status === 'playing' ? <Pause size={22} /> : <Play size={22} />}
        </button>
        <button type="button" className="player-button" onClick={onNext} aria-label="下一句">
          <SkipForward size={19} />
        </button>
        <button type="button" className="player-button" onClick={onStop} aria-label="停止朗读">
          <Square size={17} />
        </button>
        <div className="speech-player__status">
          <strong>
            {status === 'paused' ? '已暂停' : '正在朗读'}
          </strong>
          <span>
            第 {Math.max(0, activeIndex) + 1} / {queue.length} 句
            {voiceName ? ` · ${voiceName}` : ''}
          </span>
        </div>
        <label className="speech-player__rate">
          <Gauge size={17} />
          <span>{rate.toFixed(2).replace(/0$/, '')}×</span>
          <input
            type="range"
            min="0.5"
            max="2"
            step="0.05"
            value={rate}
            aria-label="朗读语速"
            onChange={(event) => onRateChange(Number(event.target.value))}
          />
        </label>
      </div>
    </section>
  )
}
