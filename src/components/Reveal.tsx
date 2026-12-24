import { motion, useReducedMotion } from 'framer-motion'
import { useEffect, useRef } from 'react'
import { useNavigate } from 'react-router'
import { celebrate } from '../lib/confetti'

/** The full-screen moment a visitor sees once, when the celebration opens. */
export function Reveal({ onDone }: { onDone: () => void }) {
  const calm = useReducedMotion()
  const navigate = useNavigate()
  const button = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const timer = setTimeout(() => celebrate(7), 1300)
    document.body.style.overflow = 'hidden'
    button.current?.focus()
    return () => {
      clearTimeout(timer)
      document.body.style.overflow = ''
    }
  }, [])

  const rise = (delay: number) => ({
    initial: { opacity: 0, y: calm ? 0 : 24 }, animate: { opacity: 1, y: 0 },
    transition: { delay: calm ? 0 : delay, duration: 0.9 },
  })
  return (
    <motion.div role="dialog" aria-modal aria-label="The celebration is open" exit={{ opacity: 0 }}
      onKeyDown={(e) => e.key === 'Escape' && onDone()}
      className="fixed inset-0 z-50 grid place-items-center overflow-hidden bg-night px-6 text-center text-ivory">
      <div className="relative max-w-4xl">
        <motion.p {...rise(1.1)} className="font-serif text-2xl text-blush italic">Happy birthday, Mrs Adetooke Abiodun Aderemi Orisi</motion.p>
        <motion.h2 {...rise(1.5)} className="mt-5 text-4xl leading-tight text-champagne sm:text-6xl">
          60 YEARS OF LOVE, GRACE &amp; BEAUTIFUL MEMORIES
        </motion.h2>
        <motion.p {...rise(2)} className="mx-auto mt-6 max-w-lg text-blush">
          Every word, voice and smile gathered for you is ready to open.
        </motion.p>
        <motion.div {...rise(2.4)}>
          <button ref={button} className="btn-gold mt-8" onClick={() => { onDone(); navigate('/tributes') }}>Open the tributes</button>
        </motion.div>
      </div>
      {!calm && ['left', 'right'].map((side) => (
        <motion.div key={side} aria-hidden initial={{ x: 0 }} animate={{ x: side === 'left' ? '-101%' : '101%' }}
          transition={{ delay: 0.5, duration: 1.6, ease: [0.7, 0, 0.2, 1] }}
          className={`weave pointer-events-none absolute inset-y-0 w-1/2 ${side === 'left' ? 'left-0' : 'right-0'}`} />
      ))}
    </motion.div>
  )
}
