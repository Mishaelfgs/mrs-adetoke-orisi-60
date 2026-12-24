import { useEffect, useState } from 'react'
import { photoUrl, supabase } from '../../lib/supabase'

export interface Photo { id: string; url: string; caption: string; featured: boolean }

const placeholder = (n: number, from: string, to: string): Photo => ({
  id: `placeholder-${n}`, caption: `Placeholder ${n}, shown only during development`, featured: n === 1,
  url: `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 900 1100"><defs><linearGradient id="g" x2="1" y2="1"><stop stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient></defs><rect width="900" height="1100" fill="url(#g)"/><text x="450" y="600" text-anchor="middle" font-family="Georgia" font-size="200" fill="#ffffff99">60</text></svg>`)}`,
})
const placeholders = import.meta.env.DEV
  ? [placeholder(1, '#6b2c66', '#c39a45'), placeholder(2, '#b03a64', '#ead3a0'), placeholder(3, '#3a1238', '#b03a64')]
  : []

/** The administrators' photographs. Null while loading. */
export function usePhotos() {
  const [photos, setPhotos] = useState<Photo[] | null>(supabase ? null : placeholders)
  useEffect(() => {
    if (!supabase) return
    let live = true
    supabase.from('gallery_images').select('id,storage_path,caption,is_featured').order('sort_order').order('created_at')
      .then(({ data }) => {
        if (!live) return
        const rows = (data ?? []).map((p) => ({ id: p.id, url: photoUrl(p.storage_path), caption: p.caption, featured: p.is_featured }))
        setPhotos(rows.length ? rows : placeholders)
      })
    return () => { live = false }
  }, [])
  return photos
}
