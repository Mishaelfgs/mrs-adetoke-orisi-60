import { inZone, type AdminData } from './useAdminData'

export function Overview({ data, onOpen }: { data: AdminData; onOpen: (tab: 'written' | 'voice' | 'video' | 'reveal') => void }) {
  const all = [...data.written, ...data.voice, ...data.video]
  const people = new Set(all.map((c) => c.contributor_name.trim().toLowerCase())).size
  const waiting = all.filter((c) => c.status === 'pending').length
  const { settings } = data
  return (
    <div className="space-y-8">
      <dl className="grid grid-cols-2 gap-x-6 border-y-2 border-gold/50 lg:grid-cols-4">
        {([['Written messages', data.written.length], ['Voice messages', data.voice.length], ['Video messages', data.video.length], ['Contributors', people]] as const).map(([label, n]) => (
          <div key={label} className="flex flex-col-reverse py-6"><dt className="text-muted">{label}</dt><dd className="font-serif text-5xl text-plum">{n}</dd></div>
        ))}
      </dl>
      <div className="grid gap-6 md:grid-cols-2">
        <section className="card">
          <h2 className="text-2xl text-plum">{waiting ? `${waiting} waiting for review` : 'Everything is reviewed'}</h2>
          <p className="mt-2 text-muted">Only approved tributes appear when the celebration opens.</p>
          {waiting > 0 && (
            <button className="btn-primary btn-small mt-5" onClick={() => onOpen((['written', 'voice', 'video'] as const).find((k) => data[k].some((c) => c.status === 'pending'))!)}>Review now</button>
          )}
        </section>
        <section className="card">
          <h2 className="text-2xl text-plum">{data.revealed ? 'The celebration is open' : 'The celebration is sealed'}</h2>
          <p className="mt-2 text-muted">
            {data.revealed ? 'Visitors can see every approved tribute.'
              : settings.schedule_enabled && settings.scheduled_for ? `Opens by itself on ${inZone(settings.scheduled_for, settings.schedule_timezone)} (${settings.schedule_timezone}).`
                : 'No automatic opening is scheduled.'}
          </p>
          <button className="btn-primary btn-small mt-5" onClick={() => onOpen('reveal')}>Manage the reveal</button>
        </section>
      </div>
    </div>
  )
}
