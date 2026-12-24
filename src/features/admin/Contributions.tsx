import { Check, Download, Play, Trash2, X } from 'lucide-react'
import { useState } from 'react'
import { FROM_FILE, MEDIA } from '../../../api/_lib/contract'
import { Confirm, Notice, Spinner } from '../../components/ui'
import { quietMusic } from '../../lib/celebration'
import { supabase } from '../../lib/supabase'
import type { Contribution, Status } from './useAdminData'

type Kind = 'written' | 'voice' | 'video'
const table = { written: 'birthday_messages', voice: 'voice_messages', video: 'video_messages' } as const
const badge = { pending: 'bg-champagne text-night', approved: 'bg-[#d9eedd] text-[#1c5330]', rejected: 'bg-[#fbdde4] text-[#7d1535]' }

export function Contributions({ kind, items, reload }: { kind: Kind; items: Contribution[]; reload: () => Promise<void> }) {
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState<Status | 'all'>('all')
  const [removing, setRemoving] = useState<Contribution | null>(null)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')

  const q = query.trim().toLowerCase()
  const shown = items.filter((i) => (status === 'all' || i.status === status) &&
    (!q || `${i.contributor_name} ${i.relationship ?? ''} ${i.message ?? ''}`.toLowerCase().includes(q)))

  const act = async (id: string, work: () => PromiseLike<{ error: unknown; data?: unknown }>) => {
    setBusy(id)
    setError('')
    const result = await work()
    if (result.error || (Array.isArray(result.data) && !result.data.length)) setError('That change was not saved. Please try again.')
    await reload()
    setBusy('')
  }
  const review = (item: Contribution, next: Status) =>
    act(item.id, () => supabase!.from(table[kind]).update({ status: next }).eq('id', item.id).select('id'))
  const remove = async (item: Contribution) => {
    await act(item.id, async () => {
      if (kind !== 'written') {
        const file = await supabase!.storage.from(MEDIA[kind].bucket).remove([item.storage_path!])
        if (file.error) return file
      }
      return supabase!.from(table[kind]).delete().eq('id', item.id).select('id')
    })
    setRemoving(null)
  }

  return (
    <div>
      <div className="mb-6 grid gap-3 sm:grid-cols-[1fr_auto]">
        <input className="field" type="search" placeholder="Search by name or words" aria-label="Search" value={query} onChange={(e) => setQuery(e.target.value)} />
        <select className="field" aria-label="Filter by status" value={status} onChange={(e) => setStatus(e.target.value as Status | 'all')}>
          <option value="all">All</option><option value="pending">Waiting</option><option value="approved">Approved</option><option value="rejected">Rejected</option>
        </select>
      </div>
      {error && <div className="mb-5"><Notice kind="error">{error}</Notice></div>}
      {!shown.length && <p className="py-12 text-center text-muted">{items.length ? 'Nothing matches your search.' : 'Nothing has arrived yet.'}</p>}
      <ul className="space-y-5">
        {shown.map((item) => (
          <li key={item.id} className="card">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="font-sans text-xl font-semibold text-plum">{item.contributor_name}</h3>
                <p className="text-base text-muted">
                  {[item.relationship, new Date(item.created_at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }),
                    item.duration_seconds && `${item.duration_seconds} seconds`,
                    kind === 'video' && (item.storage_path!.startsWith(FROM_FILE) ? 'uploaded from a file' : 'recorded here')].filter(Boolean).join(', ')}
                </p>
              </div>
              <span className={`rounded-full px-3 py-1 text-base font-semibold ${badge[item.status]}`}>{item.status === 'pending' ? 'Waiting' : item.status === 'approved' ? 'Approved' : 'Rejected'}</span>
            </div>
            {kind === 'written' ? <p className="mt-4 break-words whitespace-pre-line">{item.message}</p> : <Media kind={kind} item={item} />}
            <div className="mt-5 flex flex-wrap gap-3">
              {item.status !== 'approved' && <button className="btn-primary btn-small" disabled={!!busy} onClick={() => review(item, 'approved')}>{busy === item.id ? <Spinner /> : <Check className="size-5" aria-hidden />}Approve</button>}
              {item.status !== 'rejected' && <button className="btn-line btn-small text-plum" disabled={!!busy} onClick={() => review(item, 'rejected')}><X className="size-5" aria-hidden />Reject</button>}
              <button className="btn-line btn-small text-rose" disabled={!!busy} onClick={() => setRemoving(item)}><Trash2 className="size-5" aria-hidden />Delete</button>
            </div>
          </li>
        ))}
      </ul>
      {removing && (
        <Confirm title={`Delete the tribute from ${removing.contributor_name}?`} action="Delete for good" busy={!!busy}
          onConfirm={() => remove(removing)} onClose={() => setRemoving(null)}>
          This cannot be undone. To hide it but keep it, choose Reject instead.
        </Confirm>
      )}
    </div>
  )
}

function Media({ kind, item }: { kind: 'voice' | 'video'; item: Contribution }) {
  const [url, setUrl] = useState('')
  const [failed, setFailed] = useState(false)
  const sign = async (download?: string) => {
    setFailed(false)
    const { data, error } = await supabase!.storage.from(MEDIA[kind].bucket)
      .createSignedUrl(item.storage_path!, 900, download ? { download } : undefined)
    if (error) setFailed(true)
    return data?.signedUrl ?? ''
  }
  const save = async () => {
    const name = `${item.contributor_name.replace(/[^\p{L}\p{N}]+/gu, '-')}-${kind}.${item.storage_path!.split('.').pop()}`
    const link = await sign(name)
    if (link) window.location.assign(link)
  }
  return (
    <div className="mt-4">
      {url && (kind === 'video'
        ? <video src={url} controls autoPlay playsInline onPlay={quietMusic} className="mb-4 max-h-[60svh] max-w-full rounded-2xl bg-night" />
        : <audio src={url} controls autoPlay onPlay={quietMusic} className="mb-4 w-full" />)}
      {failed && <div className="mb-4"><Notice kind="error">We could not open this recording. Please try again.</Notice></div>}
      <div className="flex flex-wrap gap-3">
        {!url && <button className="btn-gold btn-small" onClick={async () => setUrl(await sign())}><Play className="size-5" aria-hidden />Play</button>}
        <button className="btn-line btn-small text-plum" onClick={save}><Download className="size-5" aria-hidden />Download</button>
      </div>
    </div>
  )
}
