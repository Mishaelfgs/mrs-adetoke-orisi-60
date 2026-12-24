import { Lock, Play } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import type { MediaKind } from '../../api/_lib/contract'
import { Notice, PageTitle, Spinner } from '../components/ui'
import { tributeUrl } from '../lib/api'
import { quietMusic, useCelebration } from '../lib/celebration'
import { supabase } from '../lib/supabase'
import { WrittenWish } from './MessagePage'

interface Wish { id: string; contributor_name: string; relationship: string | null; message: string }
interface Recording { id: string; contributor_name: string; relationship: string | null; duration_seconds: number }
interface Wall { written: Wish[]; voice: Recording[]; video: Recording[] }

const tabs = [['written', 'Written Wishes'], ['voice', 'Voice Messages'], ['video', 'Video Tributes']] as const

export default function TributesPage() {
  const { loaded, revealed } = useCelebration()
  if (!loaded) return <p className="flex justify-center py-32" role="status"><Spinner /><span className="sr-only">Loading</span></p>
  if (!revealed) {
    return (
      <div className="grid min-h-[75svh] place-items-center bg-linear-to-b from-night to-plum px-5 text-center text-ivory">
        <div className="max-w-2xl">
          <Lock className="mx-auto size-10 text-champagne" strokeWidth={1.5} aria-hidden />
          <h1 className="mt-6 text-4xl leading-tight text-champagne sm:text-6xl">Something beautiful is waiting to be unveiled...</h1>
          <p className="mt-6 text-blush">Every tribute stays sealed until the celebration opens. There is still time to add yours.</p>
          <Link to="/message" className="btn-gold mt-8">Leave a birthday message</Link>
        </div>
      </div>
    )
  }
  return <TributeWall />
}

function TributeWall() {
  const [tab, setTab] = useState<keyof Wall>('written')
  const [wall, setWall] = useState<Wall | null>(null)
  const [error, setError] = useState(false)

  useEffect(() => {
    let live = true
    const recordings = (kind: MediaKind) => supabase!.from(`${kind}_messages`)
      .select('id,contributor_name,relationship,duration_seconds').eq('status', 'approved').order('created_at')
    Promise.all([
      supabase!.from('birthday_messages').select('id,contributor_name,relationship,message').eq('status', 'approved').order('created_at'),
      recordings('voice'), recordings('video'),
    ]).then(([written, voice, video]) => {
      if (!live) return
      if (written.error || voice.error || video.error) return setError(true)
      setWall({ written: written.data, voice: voice.data, video: video.data })
    })
    return () => { live = false }
  }, [])

  return (
    <>
      <PageTitle title="60 YEARS OF LOVE, GRACE & BEAUTIFUL MEMORIES">From everyone who loves you, Mrs Adetooke Abiodun Aderemi Orisi.</PageTitle>
      <div className="mx-auto max-w-6xl px-5">
        <div className="mb-8 flex flex-wrap justify-center gap-2" role="group" aria-label="Choose a kind of tribute">
          {tabs.map(([key, label]) => (
            <button key={key} aria-pressed={tab === key} onClick={() => setTab(key)}
              className={`btn-small cursor-pointer rounded-full font-semibold transition ${tab === key ? 'bg-plum text-ivory' : 'bg-cream text-plum hover:bg-champagne'}`}>
              {label}{wall && ` (${wall[key].length})`}
            </button>
          ))}
        </div>
        {error ? <Notice kind="error">We could not load the tributes. Please refresh the page.</Notice>
          : !wall ? <p className="flex justify-center py-16" role="status"><Spinner /></p>
            : wall[tab].length === 0 ? (
              <div className="py-12 text-center text-muted">
                <p>Nothing here yet. Yours could be the first.</p>
                <Link className="btn-primary mt-6" to={tab === 'written' ? '/message' : `/${tab}`}>Add a tribute</Link>
              </div>
            ) : tab === 'written' ? (
              <div className="gap-6 sm:columns-2 lg:columns-3">
                {wall.written.map((w) => <div key={w.id} className="mb-6 break-inside-avoid"><WrittenWish name={w.contributor_name} relationship={w.relationship} message={w.message} /></div>)}
              </div>
            ) : (
              <div className="grid items-start gap-6 sm:grid-cols-2 lg:grid-cols-3">
                {wall[tab].map((r) => <Player key={r.id} kind={tab} item={r} />)}
              </div>
            )}
      </div>
    </>
  )
}

/** Fetches a short-lived link only when someone presses play. */
function Player({ kind, item }: { kind: MediaKind; item: Recording }) {
  const [url, setUrl] = useState('')
  const [state, setState] = useState<'idle' | 'busy' | 'error'>('idle')
  const load = async () => {
    setState('busy')
    quietMusic()
    try {
      setUrl(await tributeUrl(kind, item.id))
      setState('idle')
    } catch {
      setState('error')
    }
  }
  const media = { src: url, controls: true, autoPlay: true, onPlay: quietMusic, onError: () => { setUrl(''); setState('error') } }
  const time = `${Math.floor(item.duration_seconds / 60)}:${String(item.duration_seconds % 60).padStart(2, '0')}`
  return (
    <figure className="overflow-hidden rounded-3xl border border-gold/30 bg-white">
      {url ? (kind === 'video' ? <video {...media} playsInline className="max-h-[70svh] w-full bg-night" /> : <div className="bg-plum p-5"><audio {...media} className="w-full" /></div>) : (
        <button onClick={load} disabled={state === 'busy'} aria-label={`Play ${kind} message from ${item.contributor_name}`}
          className={`grid w-full cursor-pointer place-items-center bg-linear-to-br from-plum to-rose text-ivory ${kind === 'video' ? 'aspect-4/3' : 'h-28'}`}>
          <span className="grid size-16 place-items-center rounded-full bg-champagne text-night">{state === 'busy' ? <Spinner /> : <Play className="ml-1 fill-current" aria-hidden />}</span>
        </button>
      )}
      <figcaption className="flex justify-between gap-4 p-5">
        <span><strong className="text-plum">{item.contributor_name}</strong>{item.relationship && <span className="block text-base text-muted">{item.relationship}</span>}</span>
        <span className="text-base text-muted">{time}</span>
      </figcaption>
      {state === 'error' && <div className="px-5 pb-5"><Notice kind="error">This would not play. Please try again, or use another browser.</Notice></div>}
    </figure>
  )
}
