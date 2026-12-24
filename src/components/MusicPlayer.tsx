import { Music, Pause, Volume2, VolumeX } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { musicAllowed } from '../lib/celebration'

/** Never starts by itself: browsers block that, and visitors should choose. */
export function MusicPlayer() {
  const audio = useRef<HTMLAudioElement>(null)
  const tabs = useRef<BroadcastChannel | null>(null)
  const [playing, setPlaying] = useState(false)
  const [muted, setMuted] = useState(false)
  const [problem, setProblem] = useState<'' | 'failed' | 'recording'>('')

  useEffect(() => {
    const pause = () => audio.current?.pause()
    // Any other sound on the page, such as a tribute or a guest's own recording, takes over.
    const onPlay = (e: Event) => {
      const other = e.target
      if (other instanceof HTMLMediaElement && other !== audio.current && !other.muted) pause()
    }
    window.addEventListener('celebration:quiet', pause)
    document.addEventListener('play', onPlay, true)
    // Only one open tab plays at a time.
    const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('celebration-music')
    if (channel) channel.onmessage = pause
    tabs.current = channel
    return () => {
      window.removeEventListener('celebration:quiet', pause)
      document.removeEventListener('play', onPlay, true)
      channel?.close()
    }
  }, [])

  useEffect(() => {
    if (problem !== 'recording') return
    const timer = setTimeout(() => setProblem(''), 3000)
    return () => clearTimeout(timer)
  }, [problem])

  const toggle = async () => {
    const el = audio.current
    if (!el) return
    if (!el.paused) return el.pause()
    if (!musicAllowed()) return setProblem('recording')
    for (const other of document.querySelectorAll<HTMLMediaElement>('audio, video')) {
      if (other !== el && !other.muted) other.pause()
    }
    el.volume = 0.45
    // After a dropped connection the file has to be opened again.
    if (el.error) el.load()
    try {
      await el.play()
      setProblem('')
    } catch (error) {
      // Pausing while the music is still loading is not a failure.
      setProblem((error as Error).name === 'AbortError' ? '' : 'failed')
    }
  }

  return (
    <div className="fixed right-4 bottom-4 z-40 flex items-center rounded-full border border-champagne/50 bg-plum text-ivory shadow-lg shadow-night/25">
      <audio ref={audio} src="/audio/oba-ni-jesu-live.mp3" loop preload="none" muted={muted}
        onPlay={() => { setPlaying(true); tabs.current?.postMessage('playing') }} onPause={() => setPlaying(false)}
        onError={() => { setPlaying(false); setProblem('failed') }} />
      <button onClick={toggle} className="flex min-h-12 cursor-pointer items-center gap-2 rounded-full px-4 text-base font-semibold">
        {playing ? <Pause className="size-5" aria-hidden /> : <Music className="size-5" aria-hidden />}
        {problem === 'failed' ? 'Tap to retry' : problem === 'recording' ? 'Off while recording' : playing ? 'Pause music' : 'Play music'}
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
