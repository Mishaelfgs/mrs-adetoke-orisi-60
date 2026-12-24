import { Check, Copy, RefreshCw, Sparkles } from 'lucide-react'
import { useId, useState, type FormEvent } from 'react'
import { DETAILS_MAX, LENGTHS, RELATIONSHIPS, TONES } from '../../api/_lib/contract'
import { Notice, Spinner } from '../components/ui'
import { post } from '../lib/api'

export function WritingHelper({ onUse }: { onUse: (message: string, relationship: string) => void }) {
  const id = useId()
  const [form, setForm] = useState({ relationship: '', tone: TONES[0] as string, length: 'Medium', details: '' })
  const [suggestions, setSuggestions] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(-1)

  const generate = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    setCopied(-1)
    try {
      setSuggestions((await post<{ suggestions: string[] }>('/api/ai', form)).suggestions)
    } catch (err) {
      setError((err as Error).message)
    }
    setBusy(false)
  }
  const copy = async (text: string, i: number) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(i)
    } catch {
      setError('Your browser would not copy that. Choose “Use this message” instead.')
    }
  }
  const select = (key: 'relationship' | 'tone' | 'length', label: string, options: readonly string[], blank?: string) => (
    <div>
      <label htmlFor={id + key} className="mb-2 block font-semibold">{label}</label>
      <select id={id + key} className="field" required value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })}>
        {blank && <option value="" disabled>{blank}</option>}
        {options.map((o) => <option key={o}>{o}</option>)}
      </select>
    </div>
  )

  return (
    <div>
      <form className="card space-y-5" onSubmit={generate}>
        <p className="text-muted">Answer a few questions and we’ll suggest three messages. You can change every word before you send it.</p>
        <div className="grid gap-5 sm:grid-cols-3">
          {select('relationship', 'You are her…', RELATIONSHIPS, 'Choose one')}
          {select('tone', 'Tone', TONES)}
          {select('length', 'Length', LENGTHS)}
        </div>
        <div>
          <label htmlFor={`${id}d`} className="mb-2 block font-semibold">
            What makes Mrs Adetooke Abiodun Aderemi Orisi special to you? <span className="font-normal text-muted">(optional)</span>
          </label>
          <textarea id={`${id}d`} rows={4} maxLength={DETAILS_MAX} className="field" value={form.details}
            onChange={(e) => setForm({ ...form, details: e.target.value })} placeholder="A memory, something she taught you, or what you admire" />
        </div>
        {error && <Notice kind="error">{error}</Notice>}
        <button className="btn-primary w-full sm:w-auto" disabled={busy}>
          {busy ? <Spinner /> : suggestions.length ? <RefreshCw aria-hidden /> : <Sparkles aria-hidden />}
          {busy ? 'Writing…' : suggestions.length ? 'Suggest three more' : 'Suggest messages'}
        </button>
      </form>
      <div aria-live="polite" className="mt-6 space-y-5">
        {suggestions.map((text, i) => (
          <article key={text} className="card">
            <h3 className="sr-only">Suggestion {i + 1}</h3>
            <p className="font-serif text-xl leading-relaxed whitespace-pre-line">{text}</p>
            <div className="mt-5 flex flex-wrap gap-3">
              <button className="btn-primary btn-small" onClick={() => onUse(text, form.relationship)}><Check className="size-5" aria-hidden />Use this message</button>
              <button className="btn-line btn-small text-plum" onClick={() => copy(text, i)}><Copy className="size-5" aria-hidden />{copied === i ? 'Copied' : 'Copy'}</button>
            </div>
          </article>
        ))}
      </div>
    </div>
  )
}
