import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'

export type Status = 'pending' | 'approved' | 'rejected'
export interface Contribution {
  id: string; contributor_name: string; relationship: string | null; status: Status; created_at: string
  message?: string; storage_path?: string; duration_seconds?: number; size_bytes?: number
}
export interface AdminPhoto { id: string; storage_path: string; caption: string; sort_order: number; is_featured: boolean }
export interface Settings {
  is_revealed: boolean; revealed_at: string | null; schedule_enabled: boolean; scheduled_for: string | null; schedule_timezone: string
}
export interface AdminData {
  written: Contribution[]; voice: Contribution[]; video: Contribution[]
  photos: AdminPhoto[]; admins: { id: string; email: string }[]; settings: Settings; revealed: boolean
}

export function useAdminData() {
  const [data, setData] = useState<AdminData | null>(null)
  const [error, setError] = useState('')
  const reload = useCallback(async () => {
    const db = supabase!
    const [written, voice, video, photos, admins, settings, revealed] = await Promise.all([
      db.from('birthday_messages').select('*').order('created_at', { ascending: false }),
      db.from('voice_messages').select('*').order('created_at', { ascending: false }),
      db.from('video_messages').select('*').order('created_at', { ascending: false }),
      db.from('gallery_images').select('*').order('sort_order').order('created_at'),
      db.from('administrators').select('id,email').order('created_at'),
      db.from('celebration_settings').select('*').single(),
      db.rpc('is_revealed'),
    ])
    const failed = [written, voice, video, photos, admins, settings, revealed].some((r) => r.error)
    if (failed) return setError('We could not load the latest information.')
    setError('')
    setData({
      written: written.data!, voice: voice.data!, video: video.data!, photos: photos.data!,
      admins: admins.data!, settings: settings.data!, revealed: revealed.data === true,
    })
  }, [])
  useEffect(() => {
    const first = setTimeout(reload, 0)
    const timer = setInterval(() => { if (!document.hidden) void reload() }, 30_000)
    return () => { clearTimeout(first); clearInterval(timer) }
  }, [reload])
  return { data, error, reload }
}

export const inZone = (iso: string, timeZone: string) =>
  new Intl.DateTimeFormat('en-GB', { dateStyle: 'full', timeStyle: 'short', timeZone }).format(new Date(iso))
