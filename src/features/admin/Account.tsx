import { useState, type FormEvent } from 'react'
import { Notice, Spinner } from '../../components/ui'
import { supabase } from '../../lib/supabase'

export function Account({ email, admins }: { email: string; admins: { id: string; email: string }[] }) {
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null)
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const form = e.currentTarget
    const values = new FormData(form)
    if (values.get('password') !== values.get('again')) return setResult({ ok: false, text: 'The two passwords do not match.' })
    setBusy(true)
    const { error } = await supabase!.auth.updateUser({ password: String(values.get('password')) })
    setBusy(false)
    setResult(error ? { ok: false, text: error.message } : { ok: true, text: 'Your password is changed.' })
    if (!error) form.reset()
  }
  return (
    <div className="grid gap-6 md:grid-cols-2">
      <section className="card">
        <h2 className="text-2xl text-plum">Administrators</h2>
        <ul className="mt-4 space-y-2">{admins.map((a) => <li key={a.id} className="break-all">{a.email}{a.email === email.toLowerCase() && ' (you)'}</li>)}</ul>
        <p className="mt-4 text-base text-muted">There can only be two. Both can review tributes and open the celebration.</p>
      </section>
      <form className="card space-y-5" onSubmit={submit}>
        <h2 className="text-2xl text-plum">Change your password</h2>
        <label className="block font-semibold">New password<input className="field mt-2" type="password" name="password" minLength={12} required autoComplete="new-password" /></label>
        <label className="block font-semibold">New password again<input className="field mt-2" type="password" name="again" minLength={12} required autoComplete="new-password" /></label>
        {result && <Notice kind={result.ok ? 'success' : 'error'}>{result.text}</Notice>}
        <button className="btn-primary btn-small" disabled={busy}>{busy && <Spinner />}Change password</button>
      </form>
    </div>
  )
}
