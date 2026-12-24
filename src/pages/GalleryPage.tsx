import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { ChevronLeft, ChevronRight, Expand, Pause, Play, X } from 'lucide-react'
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { PageTitle, Spinner } from '../components/ui'
import { usePhotos, type Photo } from '../features/gallery/usePhotos'

const round = 'grid size-12 cursor-pointer place-items-center rounded-full bg-night/70 text-ivory transition hover:bg-night'

export default function GalleryPage() {
  const photos = usePhotos()
  return (
    <>
      <PageTitle title="Her memories, in pictures" />
      {photos === null ? <p className="flex justify-center py-20" role="status"><Spinner /><span className="sr-only">Loading photographs</span></p>
        : photos.length === 0 ? <p className="mx-auto max-w-md px-5 py-12 text-center text-muted">Her photographs are being gathered. Please come back soon.</p>
          : <Gallery photos={photos} />}
    </>
  )
}

function Gallery({ photos }: { photos: Photo[] }) {
  const calm = useReducedMotion()
  const [index, setIndex] = useState(0)
  const [playing, setPlaying] = useState(!calm)
  const [full, setFull] = useState(false)
  const go = (step: number) => setIndex((i) => (i + step + photos.length) % photos.length)
  const stage = { photos, index, go, playing, setPlaying }

  return (
    <div className="mx-auto max-w-6xl px-5">
      <section aria-label="Slideshow" aria-roledescription="carousel" onKeyDown={arrowKeys(go)}>
        <div className="relative h-[62svh] overflow-hidden rounded-3xl bg-plum">
          <Stage {...stage} active={!full}>
            <button className={round} aria-label="View full screen" onClick={() => { setPlaying(false); setFull(true) }}><Expand aria-hidden /></button>
          </Stage>
        </div>
        <p className="mt-4 min-h-8 text-center font-serif text-xl text-plum">{photos[index].caption}</p>
      </section>
      <ul className="mt-8 grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4">
        {photos.map((p, i) => (
          <li key={p.id}>
            <Tile photo={p} label={`Open ${p.caption || `photograph ${i + 1}`}`} onOpen={() => { setIndex(i); setPlaying(false); setFull(true) }} />
          </li>
        ))}
      </ul>
      {full && (
        <FullScreen onKeyDown={arrowKeys(go)} onClose={() => { setFull(false); setPlaying(false) }} caption={photos[index].caption}>
          <Stage {...stage} active>
            <button className={round} aria-label="Close" onClick={() => { setFull(false); setPlaying(false) }}><X aria-hidden /></button>
          </Stage>
        </FullScreen>
      )}
    </div>
  )
}

const arrowKeys = (go: (step: number) => void) => (e: KeyboardEvent) => {
  if (e.key === 'ArrowLeft') go(-1)
  if (e.key === 'ArrowRight') go(1)
}

/** One photograph at a time, with swipe, arrows and slideshow. Used on the page and full screen. */
function Stage({ photos, index, go, playing, setPlaying, active, children }: {
  photos: Photo[]; index: number; go: (step: number) => void; playing: boolean; setPlaying: (v: boolean) => void
  /** Only the visible stage moves the slideshow on. */
  active: boolean; children: ReactNode
}) {
  const calm = useReducedMotion()
  // By photograph, because one that is still fading out can come back without loading again.
  const [loaded, setLoaded] = useState<Record<string, boolean>>({})
  const photo = photos[index]
  const many = photos.length > 1
  const ready = photo.id in loaded
  const settle = (ok: boolean) => setLoaded((old) => ({ ...old, [photo.id]: ok }))
  const latest = useRef(go)
  useEffect(() => { latest.current = go })

  // Waits for the photograph to arrive, so slow connections do not skip past it.
  useEffect(() => {
    if (!playing || !many || !active || !ready) return
    const timer = setTimeout(() => latest.current(1), 5500)
    return () => clearTimeout(timer)
  }, [playing, many, active, ready, index])

  // Fetch the neighbours early, so moving on feels instant.
  useEffect(() => {
    if (!ready || !many || !active) return
    for (const step of [1, -1]) new Image().src = photos[(index + step + photos.length) % photos.length].url
  }, [ready, many, active, index, photos])

  return (
    <>
      <AnimatePresence>
        <motion.img key={photo.id} src={photo.url} alt={photo.caption || `Photograph ${index + 1} of ${photos.length}`} draggable={false}
          className="absolute inset-0 size-full touch-pan-y object-contain"
          onLoad={() => settle(true)} onError={() => settle(false)}
          initial={{ opacity: 0, scale: calm ? 1 : 1.03 }} animate={{ opacity: loaded[photo.id] ? 1 : 0, scale: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.7 }}
          drag={many ? 'x' : false} dragConstraints={{ left: 0, right: 0 }} dragElastic={0.2}
          onDragEnd={(_, info) => { if (Math.abs(info.offset.x) > 60) go(info.offset.x > 0 ? -1 : 1) }} />
      </AnimatePresence>
      {!loaded[photo.id] && (
        <p className="pointer-events-none absolute inset-0 grid place-items-center text-champagne" role="status">
          {ready ? 'This photograph could not be loaded.' : <><Spinner /><span className="sr-only">Loading photograph</span></>}
        </p>
      )}
      {many && <>
        <button className={`${round} absolute top-1/2 left-3 z-10 -translate-y-1/2`} aria-label="Previous photograph" onClick={() => go(-1)}><ChevronLeft aria-hidden /></button>
        <button className={`${round} absolute top-1/2 right-3 z-10 -translate-y-1/2`} aria-label="Next photograph" onClick={() => go(1)}><ChevronRight aria-hidden /></button>
        <p className="absolute top-3 left-3 z-10 rounded-full bg-night/70 px-4 py-2.5 text-base text-ivory tabular-nums">{index + 1} of {photos.length}</p>
      </>}
      <div className="absolute top-3 right-3 z-10 flex gap-2">
        {many && <button className={round} aria-label={playing ? 'Pause slideshow' : 'Play slideshow'} onClick={() => setPlaying(!playing)}>
          {playing ? <Pause aria-hidden /> : <Play aria-hidden />}</button>}
        {children}
      </div>
    </>
  )
}

/** The square is reserved before the photograph arrives, so the page never jumps and lazy loading works. */
function Tile({ photo, label, onOpen }: { photo: Photo; label: string; onOpen: () => void }) {
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading')
  return (
    <button className={`block aspect-square w-full cursor-pointer overflow-hidden rounded-2xl bg-champagne/40 ${state === 'loading' ? 'animate-pulse' : ''}`}
      aria-label={label} onClick={onOpen}>
      <img src={photo.url} alt="" loading="lazy" decoding="async" onLoad={() => setState('ready')} onError={() => setState('failed')}
        className={`size-full object-cover object-[50%_25%] transition duration-500 hover:scale-105 ${state === 'ready' ? '' : 'opacity-0'}`} />
    </button>
  )
}

function FullScreen({ caption, children, onKeyDown, onClose }: {
  caption: string; children: ReactNode; onKeyDown: (e: KeyboardEvent) => void; onClose: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    document.documentElement.style.overflow = 'hidden'
    return () => {
      document.documentElement.style.overflow = ''
      dialog?.close()
    }
  }, [])
  return (
    <dialog ref={ref} aria-label="Photograph" onClose={onClose} onKeyDown={onKeyDown}
      className="fixed inset-0 m-0 h-svh max-h-none w-screen max-w-none overflow-hidden bg-night p-0 text-ivory">
      {children}
      {caption && <p className="pointer-events-none absolute inset-x-0 bottom-0 bg-night/70 p-4 text-center font-serif text-lg">{caption}</p>}
    </dialog>
  )
}
