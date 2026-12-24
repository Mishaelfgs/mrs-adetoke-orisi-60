import { Camera, Circle, Download, Mic, Pause, Play, RotateCcw, Send, Square, Trash2 } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import type { MediaKind } from '../../api/_lib/contract'
import { Confirm, Notice, PageTitle, PersonFields, Spinner } from '../components/ui'
import { useRecorder } from '../features/recorder/useRecorder'
import { sendRecording } from '../lib/api'
import { celebrate } from '../lib/confetti'
import { nobody } from '../lib/person'

const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

const copy = {
  voice: { title: 'Record a voice message', intro: 'Let her hear it from you. You can record for up to 3 minutes.', allow: 'Turn on my microphone', noun: 'voice message' },
  video: { title: 'Record a video message', intro: 'Look into the camera and speak from the heart. You can record for up to 90 seconds.', allow: 'Turn on my camera', noun: 'video message' },
}

export default function RecordPage({ kind }: { kind: MediaKind }) {
  const text = copy[kind]
  const { refs: { camera, composite, overlay, meter }, ...r } = useRecorder(kind)
  const [person, setPerson] = useState(nobody)
  const [progress, setProgress] = useState<number | null>(null)
  const [failure, setFailure] = useState('')
  const [sent, setSent] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const unsent = !sent && ['recording', 'paused', 'review'].includes(r.phase)
  const live = ['starting', 'ready', 'recording', 'paused'].includes(r.phase)

  useEffect(() => {
    if (!unsent) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [unsent])

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!r.clip) return
    setFailure('')
    setProgress(0)
    try {
      const { blob, mime, duration } = r.clip
      await sendRecording({ kind, ...person, blob, mime, duration }, setProgress)
      setSent(true)
      r.discard()
      celebrate(2)
    } catch (error) {
      setFailure((error as Error).message)
    }
    setProgress(null)
  }

  if (sent) {
    return (
      <>
        <PageTitle title="Thank you!">
          Your birthday wishes have been safely delivered. Thank you for being part of Mrs Adetoke Orisi’s 60th birthday celebration!
        </PageTitle>
        <div className="flex flex-wrap justify-center gap-4 px-5">
          <button className="btn-primary" onClick={() => setSent(false)}>Record another</button>
          <Link className="btn-line text-plum" to="/message">Write a message too</Link>
        </div>
      </>
    )
  }

  return (
    <>
      <PageTitle title={text.title}>{text.intro}</PageTitle>
      <div className="mx-auto max-w-3xl space-y-6 px-5">
        {r.error && <Notice kind="error">{r.error}</Notice>}
        {r.notice && <Notice>{r.notice}</Notice>}

        <section className="card" aria-label="Recorder">
          {r.phase === 'idle' && (
            <div className="text-center">
              <ol className="mx-auto mb-8 max-w-md space-y-3 text-left">
                {[`Press the button below. If your browser asks, choose “Allow”.`, 'Press Start, then speak.', 'Press Stop, check it, and send it.'].map((step, i) => (
                  <li key={step} className="flex gap-4"><span className="font-serif text-2xl text-rose">{i + 1}</span><span className="pt-0.5">{step}</span></li>
                ))}
              </ol>
              <button className="btn-primary" onClick={r.prepare}>
                {kind === 'video' ? <Camera aria-hidden /> : <Mic aria-hidden />}{text.allow}
              </button>
              <p className="mt-5 text-base text-muted">Nothing is sent until you press Send. It stays private until the birthday celebration opens.</p>
            </div>
          )}

          {live && (
            <div>
              {kind === 'video' ? (
                <div className="relative mx-auto overflow-hidden rounded-2xl bg-night"
                  style={{ aspectRatio: r.aspect, width: `min(100%, calc(62svh * ${r.aspect}))` }}>
                  {/* This canvas is what gets recorded. The mirrored camera sits over it as a natural preview. */}
                  <canvas ref={composite} className="absolute inset-0 size-full" aria-hidden />
                  <video ref={camera} muted playsInline aria-label="Live camera preview" className="absolute inset-0 size-full -scale-x-100 object-contain" />
                  <canvas ref={overlay} className="absolute inset-0 size-full" aria-hidden />
                </div>
              ) : (
                <div ref={meter} className="flex h-40 items-center justify-center gap-1.5 rounded-2xl bg-plum px-4" aria-hidden>
                  {Array.from({ length: 31 }, (_, i) => <span key={i} className="h-28 w-1.5 scale-y-[0.06] rounded-full bg-champagne" />)}
                </div>
              )}
              {r.phase === 'starting' ? (
                <p className="mt-6 flex items-center justify-center gap-3" role="status"><Spinner />Starting. If your browser asks, choose “Allow”.</p>
              ) : (
                <>
                  <p className="mt-5 flex items-center justify-center gap-3 font-serif text-3xl text-plum tabular-nums" role="timer">
                    {r.phase === 'recording' && <span className="size-3.5 animate-pulse rounded-full bg-[#d0213f]" aria-hidden />}
                    {clock(r.seconds)} <span className="text-lg text-muted">of {clock(r.maxSeconds)}</span>
                  </p>
                  <p className="text-center text-base text-muted" role="status">
                    {{ ready: 'Ready when you are', recording: 'Recording', paused: 'Paused' }[r.phase as 'ready']}
                  </p>
                  <div className="mt-5 flex flex-wrap justify-center gap-3">
                    {r.phase === 'ready' && <>
                      <button className="btn-primary" onClick={r.start}><Circle className="fill-[#ff5b74] text-[#ff5b74]" aria-hidden />Start recording</button>
                      <button className="btn-line text-plum" onClick={r.discard}>Cancel</button>
                    </>}
                    {r.phase === 'recording' && <button className="btn-line text-plum" onClick={r.pause}><Pause aria-hidden />Pause</button>}
                    {r.phase === 'paused' && <button className="btn-line text-plum" onClick={r.resume}><Play aria-hidden />Continue</button>}
                    {r.phase !== 'ready' && <button className="btn-primary" onClick={r.stop}><Square aria-hidden />Stop</button>}
                  </div>
                </>
              )}
            </div>
          )}

          {r.phase === 'review' && r.clip && (
            <div>
              <h2 className="mb-4 text-center text-2xl text-plum">Check your recording ({clock(r.seconds)})</h2>
              {kind === 'video'
                ? <video src={r.clip.url} controls playsInline className="mx-auto max-h-[62svh] max-w-full rounded-2xl bg-night" />
                : <audio src={r.clip.url} controls className="w-full" />}
              <div className="mt-5 flex flex-wrap justify-center gap-3">
                <button className="btn-line text-plum" disabled={progress !== null} onClick={r.prepare}><RotateCcw aria-hidden />Record again</button>
                <button className="btn-line text-rose" disabled={progress !== null} onClick={() => setConfirmDelete(true)}><Trash2 aria-hidden />Delete</button>
              </div>
            </div>
          )}
        </section>

        {r.phase === 'review' && r.clip && (
          <form className="card relative space-y-6 overflow-hidden" onSubmit={submit}>
            <PersonFields value={person} onChange={setPerson} />
            {failure && (
              <Notice kind="error">
                {failure} Your recording is still here.{' '}
                <a href={r.clip.url} download={`birthday-message.${r.clip.mime.split('/')[1]}`} className="inline-flex items-center gap-1 font-semibold underline">
                  <Download className="size-4" aria-hidden />Save a copy to this device
                </a>
              </Notice>
            )}
            {progress !== null && (
              <div role="status">
                <p className="mb-2">{progress < 100 ? `Sending, ${progress}%. Please keep this page open.` : 'Almost done…'}</p>
                <div className="h-3 overflow-hidden rounded-full bg-cream"><div className="h-full bg-rose transition-all" style={{ width: `${progress}%` }} /></div>
              </div>
            )}
            <button className="btn-primary w-full" disabled={progress !== null}>
              {progress !== null ? <Spinner /> : <Send aria-hidden />}Send my {text.noun}
            </button>
          </form>
        )}
      </div>
      {confirmDelete && (
        <Confirm title="Delete this recording?" action="Delete" onClose={() => setConfirmDelete(false)}
          onConfirm={() => { setConfirmDelete(false); r.discard() }}>
          It has not been sent, and it cannot be recovered.
        </Confirm>
      )}
    </>
  )
}
