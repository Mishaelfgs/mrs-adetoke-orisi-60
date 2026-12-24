import { Camera, Circle, Download, Mic, Pause, Play, RotateCcw, Send, Square, Trash2, Upload } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import type { MediaKind } from '../../api/_lib/contract'
import { Confirm, Notice, PageTitle, PersonFields, Spinner } from '../components/ui'
import { VideoImport } from '../features/recorder/VideoImport'
import { useRecorder } from '../features/recorder/useRecorder'
import { celebrate } from '../lib/confetti'
import { getDraft } from '../lib/drafts'
import { nobody } from '../lib/person'
import { sendRecording, UploadError, type Progress } from '../lib/upload'

const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

const copy = {
  voice: { title: 'Record a voice message', intro: 'Let her hear it from you. You can record for up to 3 minutes.', allow: 'Turn on my microphone', noun: 'voice message' },
  video: { title: 'Leave a video message', intro: 'Record one now, or send one you already have. It can be up to 90 seconds long.', allow: 'Turn on my camera', noun: 'video message' },
}

function explain(error: unknown) {
  if (!(error instanceof UploadError)) return 'Something went wrong while sending.'
  if (error.reason === 'offline') return 'The connection was lost. Please check your internet, then retry.'
  if (error.reason === 'stalled') return 'The upload stopped moving, so we stopped waiting. Try to find a stronger signal, then retry.'
  return error.message
}

function describe({ stage, percent, slow }: Progress, retrying: boolean) {
  if (slow) return 'The connection is very slow and the upload has stalled. We are still trying, so please keep this page open.'
  if (stage === 'checking') return 'Trying again. First, we are checking whether your recording already arrived…'
  if (stage === 'confirming') return 'Almost done. We are making sure it arrived safely…'
  if (stage === 'preparing') return retrying ? 'Trying again…' : 'Getting ready to send…'
  return `${retrying ? 'Trying again' : 'Sending'}, ${percent}%. Please keep this page open.`
}

export default function RecordPage({ kind }: { kind: MediaKind }) {
  const text = copy[kind]
  const { refs: { camera, composite, overlay, meter }, ...r } = useRecorder(kind)
  const [person, setPerson] = useState(() => getDraft(kind)?.person ?? nobody)
  const [progress, setProgress] = useState<Progress | null>(null)
  const [tried, setTried] = useState(() => getDraft(kind)?.tried ?? false)
  // Once the server has a record of this recording, its details are fixed.
  const [registered, setRegistered] = useState(() => !!getDraft(kind)?.uploadId)
  const sending = useRef<AbortController | null>(null)
  const [failure, setFailure] = useState('')
  const [sent, setSent] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [picked, setPicked] = useState<File | null>(null)
  const [pickError, setPickError] = useState('')
  const picker = useRef<HTMLInputElement>(null)
  const uploaded = r.clip?.source === 'file'
  const unsent = !sent && ['recording', 'paused', 'review'].includes(r.phase)
  const live = ['starting', 'ready', 'recording', 'paused'].includes(r.phase)

  useEffect(() => {
    if (!unsent) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [unsent])

  // Leaving the page stops the upload. The recording is kept, and can be retried on return.
  useEffect(() => () => sending.current?.abort(), [])

  const chooseFile = () => {
    setPickError('')
    // Never fall back to sending a video without its watermark.
    if (typeof VideoEncoder !== 'undefined' && typeof VideoDecoder !== 'undefined') picker.current!.click()
    else setPickError('This browser cannot add the birthday watermark. Please open this page in an up-to-date Chrome or Safari, or record a video here instead.')
  }

  const startAfresh = () => {
    setFailure('')
    setTried(false)
    setRegistered(false)
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const draft = getDraft(kind)
    // The ref changes at once, so a quick second press cannot start a second upload.
    if (!draft || sending.current) return
    const controller = sending.current = new AbortController()
    draft.person = person
    draft.tried = true
    setFailure('')
    setProgress({ stage: draft.uploadId ? 'checking' : 'preparing', percent: 0, slow: false })
    try {
      await sendRecording(kind, draft, controller.signal, setProgress)
      setSent(true)
      startAfresh()
      r.discard()
      celebrate(2)
    } catch (error) {
      if (controller.signal.aborted) return
      setFailure(explain(error))
      setTried(true)
      setRegistered(!!draft.uploadId)
    } finally {
      sending.current = null
      setProgress(null)
    }
  }

  if (sent) {
    return (
      <>
        <PageTitle title="Thank you!">
          Your birthday wishes have been safely delivered. Thank you for being part of Mrs Adetooke Abiodun Aderemi Orisi’s 60th birthday celebration!
        </PageTitle>
        <div className="flex flex-wrap justify-center gap-4 px-5">
          <button className="btn-primary" onClick={() => setSent(false)}>{kind === 'video' ? 'Send another video' : 'Record another'}</button>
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
        {pickError && <Notice kind="error">{pickError}</Notice>}
        {r.notice && <Notice>{r.notice}</Notice>}

        <section className="card" aria-label="Recorder">
          {kind === 'video' && (
            <input ref={picker} type="file" accept="video/*" hidden aria-label="Choose a video"
              onChange={(e) => { setPicked(e.target.files?.[0] ?? null); e.target.value = '' }} />
          )}
          {r.phase === 'idle' && picked && (
            <VideoImport file={picked} onCancel={() => setPicked(null)} onError={(message) => { setPicked(null); setPickError(message) }}
              onDone={(clip) => { setPicked(null); startAfresh(); r.adopt(clip) }} />
          )}
          {r.phase === 'idle' && !picked && kind === 'video' && (
            <div className="text-center">
              <div className="grid gap-5 sm:grid-cols-2">
                <div className="flex flex-col items-center rounded-2xl bg-cream p-6">
                  <Camera className="size-9 text-rose" aria-hidden />
                  <h2 className="mt-3 text-2xl text-plum">Record a video</h2>
                  <p className="mt-2 mb-5 text-base">Use your camera now. If your browser asks, choose “Allow”. We stop at 90 seconds.</p>
                  <button className="btn-primary mt-auto w-full px-3" onClick={() => { setPickError(''); void r.prepare() }}><Camera aria-hidden />{text.allow}</button>
                </div>
                <div className="flex flex-col items-center rounded-2xl bg-cream p-6">
                  <Upload className="size-9 text-rose" aria-hidden />
                  <h2 className="mt-3 text-2xl text-plum">Upload a video</h2>
                  <p className="mt-2 mb-5 text-base">Choose an MP4, MOV or WebM from this device, no longer than 90 seconds and up to 200 MB.</p>
                  <button className="btn-primary mt-auto w-full px-3" onClick={chooseFile}><Upload aria-hidden />Choose a video</button>
                </div>
              </div>
              <p className="mt-6 text-base text-muted">Every video gets the birthday watermark. Nothing is sent until you press Send, and it stays private until the celebration opens.</p>
            </div>
          )}
          {r.phase === 'idle' && kind === 'voice' && (
            <div className="text-center">
              <ol className="mx-auto mb-8 max-w-md space-y-3 text-left">
                {[`Press the button below. If your browser asks, choose “Allow”.`, 'Press Start, then speak.', 'Press Stop, check it, and send it.'].map((step, i) => (
                  <li key={step} className="flex gap-4"><span className="font-serif text-2xl text-rose">{i + 1}</span><span className="pt-0.5">{step}</span></li>
                ))}
              </ol>
              <button className="btn-primary" onClick={r.prepare}>
                <Mic aria-hidden />{text.allow}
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
              <h2 className="mb-4 text-center text-2xl text-plum">Check your {uploaded ? 'video' : 'recording'} ({clock(r.seconds)})</h2>
              {kind === 'video'
                ? <video src={r.clip.url} controls playsInline className="mx-auto max-h-[62svh] max-w-full rounded-2xl bg-night" />
                : <audio src={r.clip.url} controls className="w-full" />}
              <div className="mt-5 flex flex-wrap justify-center gap-3">
                <button className="btn-line text-plum" disabled={progress !== null} onClick={() => { startAfresh(); if (uploaded) r.discard(); else void r.prepare() }}><RotateCcw aria-hidden />{uploaded ? 'Choose another video' : 'Record again'}</button>
                <a className="btn-line text-plum" href={r.clip.url} download={`birthday-message.${r.clip.mime.split('/')[1]}`}><Download aria-hidden />Save a copy</a>
                <button className="btn-line text-rose" disabled={progress !== null} onClick={() => setConfirmDelete(true)}><Trash2 aria-hidden />Delete</button>
              </div>
            </div>
          )}
        </section>

        {r.phase === 'review' && r.clip && (
          <form className="card relative space-y-6 overflow-hidden" onSubmit={submit}>
            <fieldset className="min-w-0" disabled={progress !== null || registered}>
              <PersonFields value={person} onChange={setPerson} />
            </fieldset>
            {tried && !failure && progress === null && <Notice>This recording has not been delivered yet. It is still here, ready to send.</Notice>}
            {failure && (
              <Notice kind="error">
                {failure} <strong>Your recording is still here.</strong> Keep this page open, or press “Save a copy” to store it on this device.
              </Notice>
            )}
            {progress !== null && (
              <div role="status">
                <p className="mb-2">{describe(progress, tried)}</p>
                <div className="h-3 overflow-hidden rounded-full bg-cream"><div className="h-full bg-rose transition-all" style={{ width: `${progress.percent}%` }} /></div>
              </div>
            )}
            <button className="btn-primary w-full" disabled={progress !== null}>
              {progress !== null ? <Spinner /> : tried ? <RotateCcw aria-hidden /> : <Send aria-hidden />}{tried ? 'Retry upload' : `Send my ${text.noun}`}
            </button>
          </form>
        )}
      </div>
      {confirmDelete && (
        <Confirm title="Delete this recording?" action="Delete" onClose={() => setConfirmDelete(false)}
          onConfirm={() => { setConfirmDelete(false); startAfresh(); r.discard() }}>
          {tried ? 'We could not confirm that it was delivered, and this copy cannot be recovered.' : 'It has not been sent, and it cannot be recovered.'}
        </Confirm>
      )}
    </>
  )
}
