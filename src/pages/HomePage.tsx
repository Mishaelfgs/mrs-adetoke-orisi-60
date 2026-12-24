import { motion, useReducedMotion } from 'framer-motion'
import { ArrowRight, Mic, PenLine, Video } from 'lucide-react'
import { Link } from 'react-router'
import { Countdown } from '../components/Countdown'
import { usePhotos } from '../features/gallery/usePhotos'
import { useCelebration } from '../lib/celebration'

const ways = [
  { to: '/message', icon: PenLine, title: 'Write', text: 'Send a birthday message. If the words won’t come, we can help you find them.', action: 'Write a message' },
  { to: '/voice', icon: Mic, title: 'Speak', text: 'Record a prayer, a song or a story in your own voice.', action: 'Record your voice' },
  { to: '/video', icon: Video, title: 'Show up', text: 'Record up to 90 seconds, or upload a video you already have.', action: 'Record a video' },
]
// Left %, size px, seconds, colour
const petals = [[6, 10, 13, '#c39a45'], [17, 6, 17, '#f3c9d3'], [33, 8, 15, '#ead3a0'], [48, 5, 19, '#b03a64'],
  [61, 9, 14, '#f3c9d3'], [74, 6, 18, '#c39a45'], [86, 11, 16, '#b03a64'], [94, 7, 12, '#ead3a0']] as const

export default function HomePage() {
  const calm = useReducedMotion()
  const { revealed } = useCelebration()
  const photos = usePhotos()
  const portrait = photos?.find((p) => p.featured) ?? photos?.[0]

  return (
    <>
      <section className="relative overflow-hidden bg-linear-to-br from-night via-plum to-plum-soft text-ivory">
        {!calm && petals.map(([left, size, time, color], i) => (
          <span key={left} aria-hidden className="petal absolute -top-5 rounded-[60%_0_60%_0]"
            style={{ left: `${left}%`, width: size, height: size * 1.6, background: color, animationDuration: `${time}s`, animationDelay: `${i * 1.3}s` }} />
        ))}
        <div className="relative mx-auto grid max-w-7xl items-center gap-10 px-5 pt-10 pb-16 lg:min-h-[calc(100svh-4.5rem)] lg:grid-cols-[1.15fr_1fr] lg:gap-16 lg:py-12">
          <motion.div initial={{ opacity: 0, y: calm ? 0 : 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.9 }} className="text-center lg:text-left">
            <h1 className="text-4xl leading-[1.05] text-champagne sm:text-6xl xl:text-7xl">MRS ADETOOKE ABIODUN ADEREMI ORISI</h1>
            <p className="mt-5 font-serif text-xl text-blush italic sm:text-3xl">Celebrating 60 Years of Grace, Love &amp; Impact.</p>
            <div className="mt-8"><Countdown /></div>
            <div className="mt-9 flex flex-col gap-3 sm:flex-row sm:justify-center lg:justify-start">
              <Link to="/message" className="btn-gold">LEAVE A BIRTHDAY MESSAGE</Link>
              <Link to="/gallery" className="btn-line text-champagne">EXPLORE HER MEMORIES</Link>
            </div>
          </motion.div>
          <motion.div initial={{ opacity: 0, scale: calm ? 1 : 0.96 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 1.1, delay: 0.2 }}
            className="relative mx-auto w-full max-w-sm lg:max-w-md">
            <div className="weave rounded-t-full rounded-b-3xl p-3">
              <div className="grid aspect-4/5 place-items-center overflow-hidden rounded-t-full rounded-b-2xl bg-linear-to-b from-champagne to-blush">
                {portrait
                  ? <img src={portrait.url} alt="Mrs Adetooke Abiodun Aderemi Orisi" className="size-full object-cover" fetchPriority="high" />
                  : <span className="font-serif text-[9rem] leading-none text-plum" aria-hidden>60</span>}
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      <section className="mx-auto max-w-3xl px-5 py-20 text-center">
        <p className="font-serif text-2xl leading-relaxed text-plum sm:text-3xl">
          On 25 December 2026, Mrs Adetooke Abiodun Aderemi Orisi turns 60. Family, friends and colleagues are gathering their words, voices and faces here as a gift to her.
        </p>
        <p className="mt-6 text-muted">
          {revealed ? 'The celebration is open. Come and see what everyone has shared.' : 'Something beautiful is waiting to be unveiled...'}
        </p>
        {revealed && <Link to="/tributes" className="btn-primary mt-6">Open the tribute wall</Link>}
      </section>

      <section className="mx-auto max-w-6xl px-5" aria-labelledby="ways">
        <h2 id="ways" className="text-4xl text-plum sm:text-5xl">Add your voice</h2>
        <div className="mt-8 grid border-t-2 border-gold/50 md:grid-cols-3 md:divide-x md:divide-gold/40">
          {ways.map(({ to, icon: Icon, title, text, action }) => (
            <Link key={to} to={to} className="group flex flex-col border-b border-gold/40 py-8 transition hover:bg-cream md:border-b-0 md:px-8">
              <Icon className="size-9 text-rose" strokeWidth={1.5} aria-hidden />
              <h3 className="mt-5 text-3xl text-plum">{title}</h3>
              <p className="mt-2 mb-6 text-muted">{text}</p>
              <span className="mt-auto flex items-center gap-2 font-semibold text-plum">{action}<ArrowRight className="size-5 transition group-hover:translate-x-1.5" aria-hidden /></span>
            </Link>
          ))}
        </div>
      </section>
    </>
  )
}
