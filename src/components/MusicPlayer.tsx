import { Music, Pause, Volume2, VolumeX } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

/** Never starts by itself: browsers block that, and visitors should choose. */
export function MusicPlayer() {
  const audio = useRef<HTMLAudioElement>(null)
  const [playing, setPlaying] = useState(false)
  const [muted, setMuted] = useState(false)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const pause = () => audio.current?.pause()
    window.addEventListener('celebration:quiet', pause)
    return () => window.removeEventListener('celebration:quiet', pause)
  }, [])

  const toggle = async () => {
    const el = audio.current
    if (!el) return
    if (!el.paused) return el.pause()
    el.volume = 0.45
    try {
      await el.play()
      setFailed(false)
    } catch (error) {
      // Pausing while the music is still loading is not a failure.
      setFailed((error as Error).name !== 'AbortError')
    }
  }

  return (
    <div className="fixed right-4 bottom-4 z-40 flex items-center rounded-full border border-champagne/50 bg-plum text-ivory shadow-lg shadow-night/25">
      <audio ref={audio} src="/audio/instrumental.mp3" loop preload="none" muted={muted}
        onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} />
      <button onClick={toggle} className="flex min-h-12 cursor-pointer items-center gap-2 rounded-full px-4 text-base font-semibold">
        {playing ? <Pause className="size-5" aria-hidden /> : <Music className="size-5" aria-hidden />}
        {failed ? 'Tap to retry' : playing ? 'Pause music' : 'Play music'}
      </button>
      {playing && (
        <button onClick={() => setMuted(!muted)} aria-label={muted ? 'Unmute music' : 'Mute music'}
          className="grid size-12 cursor-pointer place-items-center rounded-full border-l border-champagne/30">
          {muted ? <VolumeX className="size-5" aria-hidden /> : <Volume2 className="size-5" aria-hidden />}
        </button>
      )}
    </div>
  )
}
