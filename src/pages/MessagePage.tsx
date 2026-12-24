import { Eye, PenLine, Send, Sparkles } from 'lucide-react'
import { useId, useRef, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router'
import { MESSAGE_MAX } from '../../api/_lib/contract'
import { Dialog, Notice, PageTitle, PersonFields, Spinner } from '../components/ui'
import { WritingHelper } from '../features/WritingHelper'
import { post } from '../lib/api'
import { celebrate } from '../lib/confetti'
import { nobody } from '../lib/person'

export default function MessagePage() {
  const id = useId()
  const [params, setParams] = useSearchParams()
  const helping = params.has('help')
  const [person, setPerson] = useState(nobody)
  const [message, setMessage] = useState('')
  const [preview, setPreview] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [sent, setSent] = useState(false)
  const form = useRef<HTMLFormElement>(null)

  const show = (help: boolean) => setParams(help ? { help: '1' } : {}, { replace: true, preventScrollReset: true })
  const send = async (e?: FormEvent) => {
    e?.preventDefault()
    setBusy(true)
    setError('')
    try {
      await post('/api/messages', { ...person, message })
      setSent(true)
      setMessage('')
      celebrate(2)
    } catch (err) {
      setError((err as Error).message)
    }
    setPreview(false)
    setBusy(false)
  }

  if (sent) {
    return (
      <>
        <PageTitle title="Thank you!">
          Your birthday wishes have been safely delivered. Thank you for being part of Mrs Adetooke Abiodun Aderemi Orisi’s 60th birthday celebration!
        </PageTitle>
        <div className="flex flex-wrap justify-center gap-4 px-5">
          <Link className="btn-primary" to="/video">Record a video too</Link>
          <button className="btn-line text-plum" onClick={() => setSent(false)}>Write another</button>
        </div>
      </>
    )
  }

  return (
    <>
      <PageTitle title="Write her a birthday message">Your words stay private until the celebration opens.</PageTitle>
      <div className="mx-auto max-w-3xl px-5">
        <div className="mb-6 grid grid-cols-2 gap-2 rounded-full bg-cream p-1.5" role="group" aria-label="How would you like to write?">
          {([[false, 'Write my own', PenLine], [true, 'Help me write', Sparkles]] as const).map(([value, label, Icon]) => (
            <button key={label} aria-pressed={helping === value} onClick={() => show(value)}
              className={`flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-full px-3 text-base font-semibold transition sm:text-lg ${helping === value ? 'bg-plum text-ivory' : 'text-plum'}`}>
              <Icon className="size-5" aria-hidden />{label}
            </button>
          ))}
        </div>

        {/* Both stay mounted so switching never loses what someone typed. */}
        <div hidden={!helping}>
          <WritingHelper onUse={(text, relationship) => {
            setMessage(text)
            setPerson((p) => ({ ...p, relationship: p.relationship || relationship }))
            show(false)
            requestAnimationFrame(() => form.current?.scrollIntoView({ block: 'center' }))
          }} />
        </div>
        <form ref={form} hidden={helping} className="card relative space-y-6 overflow-hidden" onSubmit={send}>
          <PersonFields value={person} onChange={setPerson} />
          <div>
            <label htmlFor={`${id}m`} className="mb-2 block font-semibold">Your birthday message</label>
            <textarea id={`${id}m`} className="field font-serif leading-relaxed" rows={9} required minLength={2} maxLength={MESSAGE_MAX}
              value={message} onChange={(e) => setMessage(e.target.value)} />
            <p className="mt-1 text-right text-base text-muted">{message.length} of {MESSAGE_MAX}</p>
          </div>
          {error && <Notice kind="error">{error}</Notice>}
          <div className="flex flex-col gap-3 sm:flex-row">
            <button className="btn-primary flex-1" disabled={busy}>{busy ? <Spinner /> : <Send aria-hidden />}Send my message</button>
            <button type="button" className="btn-line flex-1 text-plum" disabled={busy}
              onClick={() => form.current?.reportValidity() && setPreview(true)}><Eye aria-hidden />Preview</button>
          </div>
        </form>
      </div>
      {preview && (
        <Dialog title="How your message will look" wide onClose={() => setPreview(false)}>
          <WrittenWish name={person.name} relationship={person.relationship} message={message} />
          <div className="mt-6 flex flex-col gap-3 sm:flex-row-reverse">
            <button className="btn-primary flex-1" disabled={busy} onClick={() => send()}>{busy ? <Spinner /> : <Send aria-hidden />}Send my message</button>
            <button className="btn-line flex-1 text-plum" disabled={busy} onClick={() => setPreview(false)}>Keep editing</button>
          </div>
        </Dialog>
      )}
    </>
  )
}

export function WrittenWish({ name, relationship, message }: { name: string; relationship?: string | null; message: string }) {
  return (
    <figure className="overflow-hidden rounded-3xl border border-gold/30 bg-white">
      <div className="weave h-1.5" aria-hidden />
      <div className="p-6">
        <blockquote className="font-serif text-xl leading-relaxed break-words whitespace-pre-line">{message}</blockquote>
        <figcaption className="mt-5"><strong className="text-plum">{name}</strong>{relationship && <span className="block text-base text-muted">{relationship}</span>}</figcaption>
      </div>
    </figure>
  )
}
