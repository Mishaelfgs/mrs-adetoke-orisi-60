import type { MediaKind } from '../../api/_lib/contract'
import { nobody, type Person } from './person'

export interface Clip {
  blob: Blob; url: string; mime: string; duration: number
  /** Set when the guest chose a saved video instead of recording one here. */
  source?: 'file'
}

/** A finished recording that has not been confirmed as delivered. */
export interface Draft {
  clip: Clip
  person: Person
  /** True once someone has pressed Send, so the next press is a retry. */
  tried: boolean
  /** The server's record of this recording. Every retry reuses it, which is what prevents duplicates. */
  uploadId?: string
}

// Kept outside the page component, so moving around the website does not lose a recording.
const drafts: Partial<Record<MediaKind, Draft>> = {}
const warn = (e: BeforeUnloadEvent) => e.preventDefault()

export const getDraft = (kind: MediaKind) => drafts[kind]

export function keepDraft(kind: MediaKind, clip: Clip) {
  dropDraft(kind)
  drafts[kind] = { clip, person: nobody, tried: false }
  window.addEventListener('beforeunload', warn)
}

/** Only for confirmed delivery, or when the guest chooses to delete or record again. */
export function dropDraft(kind: MediaKind) {
  const draft = drafts[kind]
  if (!draft) return
  URL.revokeObjectURL(draft.clip.url)
  delete drafts[kind]
  if (!drafts.voice && !drafts.video) window.removeEventListener('beforeunload', warn)
}
