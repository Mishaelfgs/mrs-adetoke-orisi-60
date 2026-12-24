import { useCallback, useEffect, useRef, useState } from 'react'
import { MEDIA, type MediaKind } from '../../../api/_lib/contract'
import { quietMusic } from '../../lib/celebration'
import { dropDraft, getDraft, keepDraft, type Clip } from '../../lib/drafts'
import { drawWatermark, loadWatermarkFont } from './watermark'

export type Phase = 'idle' | 'starting' | 'ready' | 'recording' | 'paused' | 'review'

// MP4 first: it plays everywhere, including older iPhones.
const FORMATS: Record<MediaKind, string[]> = {
  voice: ['audio/mp4;codecs=mp4a.40.2', 'audio/webm;codecs=opus', 'audio/mp4', 'audio/webm', 'audio/ogg;codecs=opus'],
  video: ['video/mp4;codecs=avc1.42E01F,mp4a.40.2', 'video/mp4;codecs=avc1,mp4a.40.2',
    'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'],
}
const LONG_SIDE = 960

interface Session {
  stream: MediaStream
  composed?: MediaStream
  recorder?: MediaRecorder
  audio?: AudioContext
  frame: number
  timer?: ReturnType<typeof setInterval>
  activeMs: number
  since: number
  lock?: WakeLockSentinel
}

function explain(error: unknown, kind: MediaKind) {
  const device = kind === 'video' ? 'camera and microphone' : 'microphone'
  const name = error instanceof DOMException ? error.name : ''
  if (name === 'NotAllowedError' || name === 'SecurityError')
    return `Your browser is blocking the ${device}. Tap the icon beside the web address, allow the ${device}, then try again.`
  if (name === 'NotFoundError' || name === 'OverconstrainedError')
    return `We could not find a ${device} on this device. Please try another phone or computer.`
  if (name === 'NotReadableError' || name === 'AbortError')
    return `Another app is using your ${device}. Close it, then try again.`
  return `We could not start your ${device}. Please try again, or use a different browser.`
}

export function useRecorder(kind: MediaKind) {
  const [phase, setPhase] = useState<Phase>(() => (getDraft(kind) ? 'review' : 'idle'))
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [seconds, setSeconds] = useState(() => Math.round(getDraft(kind)?.clip.duration ?? 0))
  const [clip, setClip] = useState<Clip | null>(() => getDraft(kind)?.clip ?? null)
  const [aspect, setAspect] = useState(4 / 3)
  const camera = useRef<HTMLVideoElement>(null)
  const composite = useRef<HTMLCanvasElement>(null)
  const overlay = useRef<HTMLCanvasElement>(null)
  const meter = useRef<HTMLDivElement>(null)
  const session = useRef<Session | null>(null)
  const attempt = useRef(0)
  const maxSeconds = MEDIA[kind].maxSeconds

  const release = useCallback(() => {
    attempt.current++
    const s = session.current
    if (!s) return
    session.current = null
    cancelAnimationFrame(s.frame)
    clearInterval(s.timer)
    if (s.recorder && s.recorder.state !== 'inactive') {
      s.recorder.onstop = null
      s.recorder.stop()
    }
    for (const track of [...s.stream.getTracks(), ...(s.composed?.getTracks() ?? [])]) {
      track.onended = null
      track.stop()
    }
    void s.audio?.close()
    void s.lock?.release().catch(() => {})
  }, [])

  useEffect(() => release, [release])

  // Keeps the background music off while the microphone is on.
  useEffect(() => {
    const refuse = (e: Event) => { if (session.current) e.preventDefault() }
    window.addEventListener('celebration:music', refuse)
    return () => window.removeEventListener('celebration:music', refuse)
  }, [])

  const elapsed = (s: Session) => s.activeMs + (s.since ? performance.now() - s.since : 0)

  const stop = useCallback(() => {
    const s = session.current
    if (!s?.recorder || s.recorder.state === 'inactive') return
    s.activeMs = elapsed(s)
    s.since = 0
    clearInterval(s.timer)
    s.recorder.stop()
  }, [])

  const pause = useCallback(() => {
    const s = session.current
    if (s?.recorder?.state !== 'recording') return
    s.recorder.pause()
    s.activeMs = elapsed(s)
    s.since = 0
    setPhase('paused')
  }, [])

  const resume = useCallback(() => {
    const s = session.current
    if (s?.recorder?.state !== 'paused') return
    s.recorder.resume()
    s.since = performance.now()
    setNotice('')
    setPhase('recording')
  }, [])

  // Browsers freeze drawing in the background, so pause instead of saving a frozen picture.
  useEffect(() => {
    const onHide = () => {
      if (document.hidden && session.current?.recorder?.state === 'recording') {
        pause()
        setNotice('We paused your recording because you left this page. Press Continue when you are ready.')
      }
    }
    document.addEventListener('visibilitychange', onHide)
    return () => document.removeEventListener('visibilitychange', onHide)
  }, [pause])

  const drawVideo = (s: Session) => {
    const video = camera.current!, canvas = composite.current!, top = overlay.current!
    const ctx = canvas.getContext('2d', { alpha: false })!
    let last = 0
    const draw = (time: number) => {
      s.frame = requestAnimationFrame(draw)
      if (time - last < 30 || !video.videoWidth) return
      last = time
      const locked = s.recorder && s.recorder.state !== 'inactive'
      const scale = Math.min(1, LONG_SIDE / Math.max(video.videoWidth, video.videoHeight))
      const w = Math.round((video.videoWidth * scale) / 2) * 2
      const h = Math.round((video.videoHeight * scale) / 2) * 2
      // The frame may follow the phone's rotation until recording starts, then stays fixed.
      if (!locked && (canvas.width !== w || canvas.height !== h)) {
        canvas.width = top.width = w
        canvas.height = top.height = h
        drawWatermark(top.getContext('2d')!, w, h)
        setAspect(w / h)
      }
      const fit = Math.min(canvas.width / w, canvas.height / h)
      ctx.fillStyle = '#230a22'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      ctx.drawImage(video, (canvas.width - w * fit) / 2, (canvas.height - h * fit) / 2, w * fit, h * fit)
      drawWatermark(ctx, canvas.width, canvas.height)
    }
    s.frame = requestAnimationFrame(draw)
  }

  const drawMeter = (s: Session) => {
    const audio = new AudioContext()
    s.audio = audio
    void audio.resume()
    const analyser = audio.createAnalyser()
    analyser.fftSize = 256
    audio.createMediaStreamSource(s.stream).connect(analyser)
    const data = new Uint8Array(analyser.frequencyBinCount)
    const draw = () => {
      s.frame = requestAnimationFrame(draw)
      analyser.getByteFrequencyData(data)
      const bars = meter.current?.children
      if (!bars) return
      for (let i = 0; i < bars.length; i++) {
        const level = data[2 + Math.floor(Math.abs(i - bars.length / 2) * 2.4)] / 255
        ;(bars[i] as HTMLElement).style.transform = `scaleY(${Math.max(0.06, level)})`
      }
    }
    draw()
  }

  /** Asks for permission and shows the live preview. */
  const prepare = useCallback(async () => {
    release()
    const mine = attempt.current
    quietMusic()
    dropDraft(kind)
    setClip(null)
    setSeconds(0)
    setError('')
    setNotice('')
    const canDraw = kind === 'voice' || 'captureStream' in HTMLCanvasElement.prototype
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined' || !canDraw) {
      setError('This browser cannot record. Please open this page in Chrome or Safari. If you followed a link inside another app, choose “Open in browser”.')
      setPhase('idle')
      return
    }
    setPhase('starting')
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
        video: kind === 'video' && {
          facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30, max: 30 },
        },
      })
      if (attempt.current !== mine) return stream.getTracks().forEach((t) => t.stop())
      const s: Session = { stream, frame: 0, activeMs: 0, since: 0 }
      session.current = s
      for (const track of stream.getTracks()) {
        track.onended = () => {
          if (s.recorder && s.recorder.state !== 'inactive') stop()
          else {
            release()
            setError(`Your ${kind === 'video' ? 'camera or microphone' : 'microphone'} was disconnected. Please try again.`)
            setPhase('idle')
          }
        }
      }
      if (kind === 'video') {
        await loadWatermarkFont()
        const video = camera.current
        if (attempt.current !== mine) return
        if (!video) throw new Error('The camera preview is missing')
        video.srcObject = stream
        await video.play()
        if (attempt.current !== mine) return
        drawVideo(s)
      } else {
        drawMeter(s)
      }
      setPhase('ready')
    } catch (e) {
      if (attempt.current !== mine) return
      release()
      setError(explain(e, kind))
      setPhase('idle')
    }
  }, [kind, release, stop])

  const start = useCallback(() => {
    const s = session.current
    if (!s) return
    quietMusic()
    try {
      let source = s.stream
      if (kind === 'video') {
        s.composed = composite.current!.captureStream(30)
        source = new MediaStream([...s.composed.getVideoTracks(), ...s.stream.getAudioTracks()])
      }
      const recorder = new MediaRecorder(source, {
        mimeType: FORMATS[kind].find((f) => MediaRecorder.isTypeSupported(f)),
        audioBitsPerSecond: 96_000,
        ...(kind === 'video' && { videoBitsPerSecond: 1_150_000 }),
      })
      const chunks: Blob[] = []
      recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data) }
      recorder.onerror = () => stop()
      recorder.onstop = () => {
        const mime = (recorder.mimeType || chunks[0]?.type || '').split(';')[0]
        const duration = Math.min(s.activeMs / 1000, maxSeconds)
        const blob = new Blob(chunks, { type: mime })
        release()
        if (!blob.size || duration < 1) {
          setError('That recording was too short to save. Please try again.')
          setPhase('idle')
          return
        }
        const finished = { blob, url: URL.createObjectURL(blob), mime, duration }
        keepDraft(kind, finished)
        setClip(finished)
        setSeconds(Math.round(duration))
        setPhase('review')
      }
      s.recorder = recorder
      recorder.start(1000)
      s.since = performance.now()
      s.timer = setInterval(() => {
        const now = elapsed(s) / 1000
        setSeconds(Math.min(Math.floor(now), maxSeconds))
        if (now >= maxSeconds) {
          setNotice('You reached the time limit, so we stopped the recording for you.')
          stop()
        }
      }, 100)
      navigator.wakeLock?.request('screen').then((lock) => {
        if (session.current === s) s.lock = lock
        else void lock.release()
      }).catch(() => {})
      setPhase('recording')
    } catch (e) {
      console.error(e)
      release()
      setError('This browser could not start recording. Please open this page in an up-to-date Chrome or Safari.')
      setPhase('idle')
    }
  }, [kind, maxSeconds, release, stop])

  /** Takes a finished video made from an uploaded file, so checking and sending work the same way. */
  const adopt = useCallback((finished: Clip) => {
    release()
    keepDraft(kind, finished)
    setClip(finished)
    setSeconds(Math.round(finished.duration))
    setError('')
    setNotice('')
    setPhase('review')
  }, [kind, release])

  const discard = useCallback(() => {
    release()
    dropDraft(kind)
    setClip(null)
    setSeconds(0)
    setNotice('')
    setPhase('idle')
  }, [kind, release])

  return {
    phase, error, notice, seconds, clip, aspect, maxSeconds,
    refs: { camera, composite, overlay, meter }, prepare, start, pause, resume, stop, adopt, discard,
  }
}
