import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { ChevronLeft, ChevronRight, Expand, Pause, Play, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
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
          : <Slideshow photos={photos} />}
    </>
  )
}

function Slideshow({ photos }: { photos: Photo[] }) {
  const calm = useReducedMotion()
  const [index, setIndex] = useState(0)
  const [playing, setPlaying] = useState(!calm)
  const [full, setFull] = useState(false)
  const photo = photos[index]
  const many = photos.length > 1
  const go = (step: number) => setIndex((i) => (i + step + photos.length) % photos.length)

  useEffect(() => {
    if (!playing || !many) return
    const timer = setTimeout(() => setIndex((i) => (i + 1) % photos.length), 5500)
    return () => clearTimeout(timer)
  }, [playing, many, index, photos.length])

  const alt = photo.caption || `Photograph ${index + 1} of ${photos.length}`
  const arrows = many && <>
    <button className={`${round} absolute top-1/2 left-3 z-10 -translate-y-1/2`} aria-label="Previous photograph" onClick={() => go(-1)}><ChevronLeft aria-hidden /></button>
    <button className={`${round} absolute top-1/2 right-3 z-10 -translate-y-1/2`} aria-label="Next photograph" onClick={() => go(1)}><ChevronRight aria-hidden /></button>
  </>

  return (
    <div className="mx-auto max-w-6xl px-5">
      <section aria-label="Slideshow" aria-roledescription="carousel"
        onKeyDown={(e) => { if (e.key === 'ArrowLeft') go(-1); if (e.key === 'ArrowRight') go(1) }}>
        <div className="relative h-[62svh] overflow-hidden rounded-3xl bg-plum">
          <AnimatePresence>
            <motion.img key={photo.id} src={photo.url} alt={alt} className="absolute inset-0 size-full object-contain"
              initial={{ opacity: 0, scale: calm ? 1 : 1.03 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.9 }}
              drag={many ? 'x' : false} dragConstraints={{ left: 0, right: 0 }} dragElastic={0.2}
              onDragEnd={(_, info) => { if (Math.abs(info.offset.x) > 60) go(info.offset.x > 0 ? -1 : 1) }} />
          </AnimatePresence>
          {arrows}
          <div className="absolute top-3 right-3 z-10 flex gap-2">
            {many && <button className={round} aria-label={playing ? 'Pause slideshow' : 'Play slideshow'} onClick={() => setPlaying(!playing)}>
              {playing ? <Pause aria-hidden /> : <Play aria-hidden />}</button>}
            <button className={round} aria-label="View full screen" onClick={() => { setPlaying(false); setFull(true) }}><Expand aria-hidden /></button>
          </div>
        </div>
        <p className="mt-4 min-h-8 text-center font-serif text-xl text-plum">{photo.caption}</p>
      </section>
      <ul className="mt-8 columns-2 gap-4 md:columns-3 lg:columns-4">
        {photos.map((p, i) => (
          <li key={p.id} className="mb-4 break-inside-avoid">
            <button className="block w-full cursor-pointer overflow-hidden rounded-2xl" aria-label={`Open ${p.caption || `photograph ${i + 1}`}`}
              onClick={() => { setIndex(i); setPlaying(false); setFull(true) }}>
              <img src={p.url} alt="" loading="lazy" className="w-full transition duration-500 hover:scale-105" />
            </button>
          </li>
        ))}
      </ul>
      {full && <FullScreen photo={photo} alt={alt} arrows={arrows} go={go} onClose={() => setFull(false)} />}
    </div>
  )
}

function FullScreen({ photo, alt, arrows, go, onClose }: {
  photo: Photo; alt: string; arrows: React.ReactNode; go: (n: number) => void; onClose: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    return () => dialog?.close()
  }, [])
  return (
    <dialog ref={ref} aria-label="Photograph" onClose={onClose}
      onKeyDown={(e) => { if (e.key === 'ArrowLeft') go(-1); if (e.key === 'ArrowRight') go(1) }}
      className="fixed inset-0 m-0 h-svh max-h-none w-screen max-w-none bg-night p-0 text-ivory">
      <img src={photo.url} alt={alt} className="size-full object-contain" />
      {photo.caption && <p className="absolute inset-x-0 bottom-0 bg-night/70 p-4 text-center font-serif text-lg">{photo.caption}</p>}
      {arrows}
      <button className={`${round} absolute top-3 right-3 z-10`} aria-label="Close" onClick={() => ref.current?.close()}><X aria-hidden /></button>
    </dialog>
  )
}
