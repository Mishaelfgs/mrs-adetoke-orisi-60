import { AnimatePresence, motion } from 'framer-motion'
import { Menu, X } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router'
import { BIRTHDAY, CelebrationContext, fetchState } from '../lib/celebration'
import { MusicPlayer } from './MusicPlayer'
import { Reveal } from './Reveal'

const links = [
  ['/', 'Home'], ['/message', 'Birthday Messages'], ['/gallery', 'Photo Gallery'],
  ['/voice', 'Voice Tributes'], ['/video', 'Video Tributes'], ['/tributes', 'Tribute Wall'],
] as const

const SEEN = 'celebration-reveal-seen'

export function Layout() {
  const { pathname } = useLocation()
  const [openAt, setOpenAt] = useState<string | null>(null)
  const [state, setState] = useState({ loaded: false, revealed: false, offset: 0 })
  const [showReveal, setShowReveal] = useState(false)
  const open = openAt === pathname

  const refresh = useCallback(async () => {
    const next = await fetchState()
    setState((old) => (next ? { loaded: true, ...next } : { ...old, loaded: true }))
    if (!next) return
    if (next.revealed && !localStorage.getItem(SEEN)) setShowReveal(true)
    if (!next.revealed) localStorage.removeItem(SEEN)
  }, [])

  useEffect(() => {
    const check = () => { if (!document.hidden) void refresh() }
    const first = setTimeout(check, 0)
    const timer = setInterval(check, 45_000)
    // Ask again just after midnight, spread out so everyone does not arrive at once.
    const wait = BIRTHDAY - Date.now()
    const midnight = wait > 0 && wait < 2 ** 31 ? setTimeout(check, wait + 500 + Math.random() * 3000) : undefined
    document.addEventListener('visibilitychange', check)
    return () => {
      clearTimeout(first)
      clearInterval(timer)
      clearTimeout(midnight)
      document.removeEventListener('visibilitychange', check)
    }
  }, [refresh])

  useEffect(() => { window.scrollTo(0, 0) }, [pathname])

  const value = useMemo(() => ({ ...state, refresh }), [state, refresh])
  // Never interrupt someone who is writing, recording or administering.
  const mayInterrupt = !['/message', '/voice', '/video', '/admin'].includes(pathname)

  return (
    <CelebrationContext value={value}>
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-ivory focus:p-4">Skip to content</a>
      <header className="sticky top-0 z-30 bg-plum text-ivory">
        <div className="mx-auto flex min-h-16 max-w-7xl items-center justify-between gap-4 px-5">
          <Link to="/" className="py-2 font-serif text-base leading-tight text-balance text-champagne sm:text-xl lg:text-lg">Mrs Adetooke Abiodun Aderemi Orisi @60</Link>
          <nav aria-label="Main" className="hidden gap-6 lg:flex">
            {links.map(([to, label]) => (
              <NavLink key={to} to={to} className={({ isActive }) =>
                `border-b-2 py-1 text-base whitespace-nowrap transition hover:text-champagne ${isActive ? 'border-champagne text-champagne' : 'border-transparent'}`}>
                {label}
              </NavLink>
            ))}
          </nav>
          <button className="grid size-12 cursor-pointer place-items-center lg:hidden" aria-expanded={open} aria-controls="menu"
            aria-label={open ? 'Close menu' : 'Open menu'} onClick={() => setOpenAt(open ? null : pathname)}>
            {open ? <X aria-hidden /> : <Menu aria-hidden />}
          </button>
        </div>
        {open && (
          <nav id="menu" aria-label="Main" className="border-t border-champagne/20 px-5 pb-5 lg:hidden">
            {links.map(([to, label]) => (
              <NavLink key={to} to={to} onClick={() => setOpenAt(null)}
                className={({ isActive }) => `block border-b border-champagne/15 py-3.5 text-xl ${isActive ? 'text-champagne' : ''}`}>
                {label}
              </NavLink>
            ))}
          </nav>
        )}
        <div className="weave h-2" aria-hidden />
      </header>
      <motion.main id="main" key={pathname} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.4 }}
        className="min-h-[70svh]">
        <Outlet />
      </motion.main>
      <footer className="mt-20 bg-plum text-blush">
        <div className="weave h-2" aria-hidden />
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-5 pt-8 pb-24 text-base">
          <p>Made with love for Mrs Adetooke Abiodun Aderemi Orisi, 25 December 2026.</p>
          <Link to="/admin" className="underline underline-offset-4">Family sign-in</Link>
        </div>
      </footer>
      <MusicPlayer />
      <AnimatePresence>
        {showReveal && mayInterrupt && (
          <Reveal onDone={() => { localStorage.setItem(SEEN, '1'); setShowReveal(false) }} />
        )}
      </AnimatePresence>
    </CelebrationContext>
  )
}
