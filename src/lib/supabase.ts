import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined

/** Null until the project's environment variables are set. */
export const supabase = url && key ? createClient(url, key) : null

export const photoUrl = (path: string) =>
  supabase?.storage.from('birthday-gallery').getPublicUrl(path).data.publicUrl ?? ''
