import type { Session } from '@supabase/supabase-js'
import { LogOut } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { Notice, PageTitle, Spinner } from '../../components/ui'
import { supabase } from '../../lib/supabase'
import { Account } from './Account'
import { Contributions } from './Contributions'
import { Overview } from './Overview'
import { Photos } from './Photos'
import { RevealControl } from './RevealControl'
import { useAdminData } from './useAdminData'

export default function AdminPage() {
  const [session, setSession] = useState<Session | null | undefined>(supabase ? undefined : null)
  const [allowed, setAllowed] = useState<{ user: string; ok: boolean } | null>(null)

  useEffect(() => {
    if (!supabase) return
    void supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = supabase.auth.onAuthStateChange((_event, next) => setSession(next))
    return () => data.subscription.unsubscribe()
  }, [])

  const user = session?.user.id
  useEffect(() => {
    if (!user) return
    // Only decides what to show. The database enforces access on every request.
    void supabase!.rpc('is_admin').then(({ data }) => setAllowed({ user, ok: data === true }))
  }, [user])

  if (!supabase) return <div className="mx-auto max-w-xl px-5 py-20"><Notice kind="error">Supabase is not set up yet. Follow the steps in README.md.</Notice></div>
  if (session === null) return <Login />
  if (!session || allowed?.user !== user) return <p className="flex justify-center py-32" role="status"><Spinner /></p>
  if (!allowed?.ok) {
    return (
      <div className="mx-auto max-w-xl space-y-5 px-5 py-20">
        <Notice kind="error">This account is not an administrator.</Notice>
        <button className="btn-primary" onClick={() => supabase!.auth.signOut()}>Sign out</button>
      </div>
    )
  }
  return <Dashboard email={session.user.email ?? ''} />
}

function Login() {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    setBusy(true)
    const { error } = await supabase!.auth.signInWithPassword({ email: String(form.get('email')), password: String(form.get('password')) })
    setBusy(false)
    if (error) setError(error.code === 'invalid_credentials' ? 'That email or password is not right.' : 'We could not sign you in. Please try again.')
  }
  return (
    <>
      <PageTitle title="Family sign-in">For the two people looking after this celebration.</PageTitle>
      <form className="card mx-5 max-w-md space-y-5 sm:mx-auto" onSubmit={submit}>
        <label className="block font-semibold">Email<input className="field mt-2" name="email" type="email" autoComplete="username" required /></label>
        <label className="block font-semibold">Password<input className="field mt-2" name="password" type="password" autoComplete="current-password" required /></label>
        {error && <Notice kind="error">{error}</Notice>}
        <button className="btn-primary w-full" disabled={busy}>{busy && <Spinner />}Sign in</button>
      </form>
    </>
  )
}

const tabs = [['overview', 'Overview'], ['written', 'Written'], ['voice', 'Voice'], ['video', 'Video'],
  ['photos', 'Photos'], ['reveal', 'Reveal'], ['account', 'Account']] as const

function Dashboard({ email }: { email: string }) {
  const [tab, setTab] = useState<(typeof tabs)[number][0]>('overview')
  const { data, error, reload } = useAdminData()
  const waiting = (key: string) =>
    key === 'written' || key === 'voice' || key === 'video' ? data?.[key].filter((i) => i.status === 'pending').length : 0

  return (
    <div className="mx-auto max-w-6xl px-5 pt-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-4xl text-plum">Celebration dashboard</h1>
        <button className="btn-line btn-small text-plum" onClick={() => supabase!.auth.signOut()}><LogOut className="size-5" aria-hidden />Sign out</button>
      </div>
      <div className="my-6 flex gap-2 overflow-x-auto pb-2" role="group" aria-label="Dashboard sections">
        {tabs.map(([key, label]) => (
          <button key={key} aria-pressed={tab === key} onClick={() => setTab(key)}
            className={`btn-small flex shrink-0 cursor-pointer items-center gap-2 rounded-full font-semibold ${tab === key ? 'bg-plum text-ivory' : 'bg-cream text-plum hover:bg-champagne'}`}>
            {label}{!!waiting(key) && <span className="rounded-full bg-rose px-2 text-sm text-white">{waiting(key)}<span className="sr-only"> waiting</span></span>}
          </button>
        ))}
      </div>
      {error && <div className="mb-6"><Notice kind="error">{error} <button className="font-semibold underline" onClick={reload}>Try again</button></Notice></div>}
      {!data ? !error && <p className="flex justify-center py-20" role="status"><Spinner /></p>
        : tab === 'overview' ? <Overview data={data} onOpen={setTab} />
          : tab === 'photos' ? <Photos photos={data.photos} reload={reload} />
            : tab === 'reveal' ? <RevealControl data={data} reload={reload} />
              : tab === 'account' ? <Account email={email} admins={data.admins} />
                : <Contributions key={tab} kind={tab} items={data[tab]} reload={reload} />}
    </div>
  )
}
