import { CircleAlert, CircleCheck, Info, LoaderCircle } from 'lucide-react'
import { useEffect, useId, useRef, type ReactNode } from 'react'
import { RELATIONSHIPS } from '../../api/_lib/contract'
import type { Person } from '../lib/person'

export function Notice({ kind = 'info', children }: { kind?: 'info' | 'error' | 'success'; children: ReactNode }) {
  const Icon = { info: Info, error: CircleAlert, success: CircleCheck }[kind]
  const tone = {
    info: 'bg-cream text-ink',
    error: 'bg-[#fdeaee] text-[#7d1535]',
    success: 'bg-[#e8f4ea] text-[#1c5330]',
  }[kind]
  return (
    <div role={kind === 'error' ? 'alert' : 'status'} className={`flex gap-3 rounded-2xl p-4 text-base ${tone}`}>
      <Icon className="mt-0.5 size-5 shrink-0" aria-hidden />
      <div>{children}</div>
    </div>
  )
}

export const Spinner = () => <LoaderCircle className="size-5 animate-spin" aria-hidden />

export function PageTitle({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <header className="mx-auto max-w-3xl px-5 pt-12 pb-8 text-center sm:pt-16">
      <h1 className="text-4xl leading-tight text-plum sm:text-6xl">{title}</h1>
      {children && <p className="mx-auto mt-4 max-w-xl text-muted">{children}</p>}
    </header>
  )
}

export function PersonFields({ value, onChange }: { value: Person; onChange: (v: Person) => void }) {
  const id = useId()
  return (
    <div className="grid gap-5 sm:grid-cols-2">
      <div>
        <label htmlFor={`${id}n`} className="mb-2 block font-semibold">Your full name</label>
        <input id={`${id}n`} className="field" required minLength={2} maxLength={80} autoComplete="name"
          value={value.name} onChange={(e) => onChange({ ...value, name: e.target.value })} />
      </div>
      <div>
        <label htmlFor={`${id}r`} className="mb-2 block font-semibold">
          How you know her <span className="font-normal text-muted">(optional)</span>
        </label>
        <select id={`${id}r`} className="field" value={value.relationship}
          onChange={(e) => onChange({ ...value, relationship: e.target.value })}>
          <option value="">Choose one</option>
          {RELATIONSHIPS.map((r) => <option key={r}>{r}</option>)}
        </select>
      </div>
      <div className="absolute -left-[9999px]" aria-hidden>
        <label>Website<input tabIndex={-1} autoComplete="off" value={value.website}
          onChange={(e) => onChange({ ...value, website: e.target.value })} /></label>
      </div>
    </div>
  )
}

export function Dialog({ title, children, onClose, wide }: {
  title: string; children: ReactNode; onClose: () => void; wide?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()
  useEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    return () => dialog?.close()
  }, [])
  return (
    <dialog ref={ref} aria-labelledby={id} onCancel={(e) => { e.preventDefault(); onClose() }}
      onClick={(e) => e.target === ref.current && onClose()}
      className={`max-h-[90svh] w-[calc(100%-2rem)] overflow-y-auto rounded-3xl bg-ivory p-0 text-ink ${wide ? 'max-w-2xl' : 'max-w-md'}`}>
      <div className="p-6 sm:p-8">
        <h2 id={id} className="text-2xl text-plum">{title}</h2>
        <div className="mt-4">{children}</div>
      </div>
    </dialog>
  )
}

export function Confirm({ title, children, action, busy, onConfirm, onClose }: {
  title: string; children: ReactNode; action: string; busy?: boolean; onConfirm: () => void; onClose: () => void
}) {
  return (
    <Dialog title={title} onClose={onClose}>
      <div className="text-muted">{children}</div>
      <div className="mt-6 flex flex-col gap-3 sm:flex-row-reverse">
        <button className="btn-primary flex-1" disabled={busy} onClick={onConfirm}>{busy && <Spinner />}{action}</button>
        <button className="btn-line flex-1 text-plum" disabled={busy} onClick={onClose}>Cancel</button>
      </div>
    </Dialog>
  )
}
