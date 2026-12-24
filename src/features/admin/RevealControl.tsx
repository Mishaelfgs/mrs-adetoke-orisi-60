import { CalendarClock, Lock, PartyPopper } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Confirm, Notice, Spinner } from '../../components/ui'
import { useCelebration } from '../../lib/celebration'
import { celebrate } from '../../lib/confetti'
import { supabase } from '../../lib/supabase'
import { inZone, type AdminData } from './useAdminData'

const zones = [...new Set(['Africa/Lagos', 'UTC', ...Intl.supportedValuesOf('timeZone')])]

/** Wall-clock parts of a moment, for the date and time inputs. */
function parts(iso: string, timeZone: string) {
  const [date, time] = new Intl.DateTimeFormat('sv-SE', { dateStyle: 'short', timeStyle: 'short', timeZone }).format(new Date(iso)).split(' ')
  return { date, time }
}

export function RevealControl({ data, reload }: { data: AdminData; reload: () => Promise<void> }) {
  const { settings, revealed } = data
  const { refresh } = useCelebration()
  const initial = settings.scheduled_for ? parts(settings.scheduled_for, settings.schedule_timezone) : { date: '2026-12-25', time: '00:00' }
  const [form, setForm] = useState({ ...initial, zone: settings.schedule_timezone })
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState('')
  const waiting = [...data.written, ...data.voice, ...data.video].filter((c) => c.status === 'pending').length

  const call = async (fn: string, args: object, done: string) => {
    setBusy(true)
    setError('')
    setSaved('')
    const { error } = await supabase!.rpc(fn, args)
    if (error) setError(error.code === 'P0001' ? error.message : 'That change was not saved. Please try again.')
    else setSaved(done)
    await Promise.all([reload(), refresh()])
    setBusy(false)
    return !error
  }
  const flip = async () => {
    const next = !revealed
    const ok = await call('set_reveal', { p_revealed: next }, next ? 'The celebration is open.' : 'The celebration is sealed again.')
    setConfirming(false)
    if (ok && next) celebrate(6)
  }
  const schedule = (e: FormEvent) => {
    e.preventDefault()
    void call('set_reveal_schedule', { p_enabled: true, p_local: `${form.date}T${form.time}`, p_timezone: form.zone }, 'The schedule is saved.')
  }

  return (
    <div className="space-y-6">
      {error && <Notice kind="error">{error}</Notice>}
      {saved && <Notice kind="success">{saved}</Notice>}
      <section className="overflow-hidden rounded-3xl bg-plum text-center text-ivory">
        <div className="weave h-2" aria-hidden />
        <div className="p-8 sm:p-12">
          <h2 className="text-3xl text-champagne sm:text-4xl">{revealed ? 'The celebration is open' : 'The celebration is sealed'}</h2>
          <p className="mx-auto mt-3 max-w-lg text-blush">
            {revealed ? 'Everyone can see the approved tributes.' : 'When you open it, every approved tribute becomes visible to anyone with the link.'}
          </p>
          {revealed
            ? <button className="btn-line mt-7 text-champagne" disabled={busy} onClick={() => setConfirming(true)}><Lock aria-hidden />Seal it again</button>
            : <button className="btn-gold mt-7 text-xl" disabled={busy} onClick={() => setConfirming(true)}><PartyPopper aria-hidden />UNLOCK THE CELEBRATION</button>}
        </div>
      </section>

      <section className="card">
        <h2 className="flex items-center gap-3 text-2xl text-plum"><CalendarClock aria-hidden />Open automatically</h2>
        <p className="mt-2 text-muted">
          {revealed ? 'The celebration is already open. Seal it first if you want to schedule it again.'
            : settings.schedule_enabled ? `Opens on ${inZone(settings.scheduled_for!, settings.schedule_timezone)} (${settings.schedule_timezone}). Nobody needs to be online.`
              : 'Nothing is scheduled. Choose when it should open by itself.'}
        </p>
        {!revealed && (
          <form className="mt-5 space-y-5" onSubmit={schedule}>
            <div className="grid gap-5 sm:grid-cols-3">
              <label className="font-semibold">Date<input type="date" required className="field mt-2" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></label>
              <label className="font-semibold">Time<input type="time" required className="field mt-2" value={form.time} onChange={(e) => setForm({ ...form, time: e.target.value })} /></label>
              <label className="font-semibold">Timezone<select className="field mt-2" value={form.zone} onChange={(e) => setForm({ ...form, zone: e.target.value })}>{zones.map((z) => <option key={z}>{z}</option>)}</select></label>
            </div>
            <div className="flex flex-wrap gap-3">
              <button className="btn-primary btn-small" disabled={busy}>{busy && <Spinner />}Save schedule</button>
              {settings.schedule_enabled && <button type="button" className="btn-line btn-small text-plum" disabled={busy}
                onClick={() => call('set_reveal_schedule', { p_enabled: false, p_local: null, p_timezone: form.zone }, 'The schedule is off.')}>Turn off the schedule</button>}
            </div>
          </form>
        )}
      </section>

      {confirming && (
        <Confirm title={revealed ? 'Seal the celebration again?' : 'Unlock the celebration?'} action={revealed ? 'Yes, seal it' : 'Yes, unlock it'}
          busy={busy} onConfirm={flip} onClose={() => setConfirming(false)}>
          {revealed
            ? 'Visitors will no longer see the tributes, and any schedule will be switched off. Recordings already playing may continue for up to ten minutes.'
            : <>Every approved tribute becomes public now.{waiting > 0 && <strong className="mt-3 block text-ink">{waiting} still waiting for review will stay hidden until you approve them.</strong>}</>}
        </Confirm>
      )}
    </div>
  )
}
