import { createContext, useContext, useEffect, useState } from 'react'
import { supabase } from './supabase'

/** The start of 25 December 2026 in Lagos, which is UTC+1 all year. */
export const BIRTHDAY = Date.parse('2026-12-25T00:00:00+01:00')

export interface Celebration {
  loaded: boolean
  revealed: boolean
  /** Server time minus this device's clock, so a wrong phone clock does not matter. */
  offset: number
  refresh: () => Promise<void>
}

export const CelebrationContext = createContext<Celebration>({
  loaded: false, revealed: false, offset: 0, refresh: async () => {},
})
export const useCelebration = () => useContext(CelebrationContext)

export async function fetchState() {
  if (!supabase) return null
  const sent = Date.now()
  const { data, error } = await supabase.rpc('get_celebration_state')
  if (error || !data) return null
  const state = data as { revealed: boolean; server_time: string }
  return { revealed: state.revealed, offset: Date.parse(state.server_time) - (sent + Date.now()) / 2 }
}

export function useRemaining() {
  const { offset } = useCelebration()
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 250)
    return () => clearInterval(timer)
  }, [])
  return Math.max(0, BIRTHDAY - (now + offset))
}

/** Asks the music player to pause, for example while someone records. */
export const quietMusic = () => window.dispatchEvent(new Event('celebration:quiet'))

/** False while someone is recording, so the music cannot end up in their message. */
export const musicAllowed = () => window.dispatchEvent(new Event('celebration:music', { cancelable: true }))
