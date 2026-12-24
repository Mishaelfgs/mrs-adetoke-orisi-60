import { useEffect, useRef } from 'react'
import { motion } from 'framer-motion'
import { useRemaining } from '../lib/celebration'
import { celebrate } from '../lib/confetti'

export function Countdown() {
  const remaining = useRemaining()
  const arrived = remaining === 0
  const fired = useRef(false)

  useEffect(() => {
    if (!arrived || fired.current) return
    fired.current = true
    celebrate()
  }, [arrived])

  if (arrived) {
    return (
      <motion.div initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.8 }} role="status">
        <p className="font-serif text-4xl text-champagne sm:text-5xl">Happy 60th birthday, Ma!</p>
        <p className="mt-3 text-blush">Today we celebrate you, with all our love.</p>
      </motion.div>
    )
  }

  const s = Math.ceil(remaining / 1000)
  const parts = [
    ['Days', Math.floor(s / 86400)], ['Hours', Math.floor(s / 3600) % 24],
    ['Minutes', Math.floor(s / 60) % 60], ['Seconds', s % 60],
  ] as const
  return (
    <div role="timer" aria-label="Time until 25 December 2026 in Lagos">
      <dl className="flex justify-center divide-x divide-champagne/30 lg:justify-start">
        {parts.map(([label, value]) => (
          <div key={label} className="flex min-w-0 flex-1 flex-col-reverse px-2 text-center first:pl-0 sm:flex-none sm:px-6">
            <dt className="mt-1 text-sm text-blush">{label}</dt>
            <dd className="font-serif text-4xl text-champagne tabular-nums sm:text-5xl">{String(value).padStart(2, '0')}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}
