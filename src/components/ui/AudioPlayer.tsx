import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { Pause, Play, RotateCcw, RotateCw, Volume2, VolumeX } from 'lucide-react'
import { cn } from '../../lib/utils'
import { Button } from './Button'

const SKIP_SECONDS = 10
const KEY_SECONDS = 5
const SPEEDS = [1, 1.25, 1.5, 2, 0.75]

const clock = (seconds: number) => {
  const total = Math.floor(seconds)
  const pad = (n: number) => String(n).padStart(2, '0')
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  return h ? `${h}:${pad(m)}:${pad(total % 60)}` : `${m}:${pad(total % 60)}`
}

/**
 * A recording's player with a seek bar as wide as its container (the browser's own controls shrink theirs to
 * nothing in a narrow space): drag or click to any point, 10 s back / forward, speed and mute. On the seek bar the
 * arrow keys move 5 s and Space plays or pauses.
 */
export function AudioPlayer({ src, className }: { src: string; className?: string }) {
  const audio = useRef<HTMLAudioElement>(null)
  const measuring = useRef(false)
  const [playing, setPlaying] = useState(false)
  const [time, setTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [speed, setSpeed] = useState(1)
  const [muted, setMuted] = useState(false)
  const [failed, setFailed] = useState(false)

  // the browser reports the position only ~4 times a second; read it every frame so the bar moves smoothly
  useEffect(() => {
    if (!playing) return
    let frame = 0
    const tick = () => {
      if (audio.current) setTime(audio.current.currentTime)
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [playing])

  const readDuration = () => {
    const el = audio.current
    if (!el) return
    if (Number.isFinite(el.duration)) {
      setDuration(el.duration)
      if (measuring.current) {
        measuring.current = false
        el.currentTime = 0
      }
    } else if (!measuring.current) {
      // some WEBM/OGG files do not state their length: jumping past the end makes the browser work it out
      measuring.current = true
      el.currentTime = 1e7
    }
  }

  const seek = (to: number) => {
    const el = audio.current
    if (!el || !duration) return
    const next = Math.min(duration, Math.max(0, to))
    el.currentTime = next
    setTime(next)
  }
  const skip = (by: number) => seek((audio.current?.currentTime ?? 0) + by)

  const toggle = () => {
    const el = audio.current
    if (!el) return
    if (el.paused) el.play().catch(() => undefined) // a file that cannot play raises onError
    else el.pause()
  }

  const nextSpeed = () => {
    const next = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length]
    if (audio.current) audio.current.playbackRate = next
    setSpeed(next)
  }

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'ArrowLeft') skip(-KEY_SECONDS)
    else if (e.key === 'ArrowRight') skip(KEY_SECONDS)
    else if (e.key === ' ') toggle()
    else return
    e.preventDefault()
  }

  if (failed) return <p className="text-xs text-red-600">This browser cannot play the recording. Download it to listen.</p>

  const ready = duration > 0
  return (
    <div className={cn('space-y-2', className)} data-testid="audio-player">
      <audio
        ref={audio}
        src={src}
        preload="auto"
        muted={muted}
        onLoadedMetadata={readDuration}
        onDurationChange={readDuration}
        onSeeked={() => !measuring.current && audio.current && setTime(audio.current.currentTime)}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
        onError={() => setFailed(true)}
      />
      <div className="flex items-center gap-3 text-xs tabular-nums text-slate-600">
        <span className="min-w-9">{clock(Math.min(time, duration || time))}</span>
        <input
          type="range"
          min={0}
          max={duration || 1}
          step="any"
          value={Math.min(time, duration || 1)}
          disabled={!ready}
          onChange={(e) => seek(Number(e.target.value))}
          onKeyDown={onKeyDown}
          aria-label="Seek in the recording"
          aria-valuetext={`${clock(time)} of ${clock(duration)}`}
          className="h-6 min-w-0 flex-1 cursor-pointer accent-brand-600 disabled:cursor-default"
        />
        <span className="min-w-9 text-right">{ready ? clock(duration) : '–:––'}</span>
      </div>
      <div className="grid grid-cols-[1fr_auto_1fr] items-center">
        <Button variant="ghost" size="sm" onClick={nextSpeed} title="Playback speed" aria-label={`Playback speed ${speed}x`} className="justify-self-start tabular-nums">
          {speed}x
        </Button>
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="sm" onClick={() => skip(-SKIP_SECONDS)} disabled={!ready} aria-label="Back 10 seconds">
            <RotateCcw className="h-4 w-4" /> 10s
          </Button>
          <Button size="icon" onClick={toggle} aria-label={playing ? 'Pause' : 'Play'} className="h-10 w-10 rounded-full">
            {playing ? <Pause className="h-5 w-5" /> : <Play className="h-5 w-5" />}
          </Button>
          <Button variant="ghost" size="sm" onClick={() => skip(SKIP_SECONDS)} disabled={!ready} aria-label="Forward 10 seconds">
            10s <RotateCw className="h-4 w-4" />
          </Button>
        </div>
        <Button variant="ghost" size="icon" onClick={() => setMuted((m) => !m)} aria-label={muted ? 'Unmute' : 'Mute'} className="justify-self-end">
          {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
        </Button>
      </div>
    </div>
  )
}
