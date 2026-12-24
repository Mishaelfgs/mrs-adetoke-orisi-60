// Rules shared by the browser and the server. Keep this file free of secrets.
import { z } from 'zod'

export const RELATIONSHIPS = [
  'Daughter', 'Son', 'Niece', 'Nephew', 'Sibling', 'Friend', 'Colleague', 'Family member', 'Other',
] as const

export const TONES = [
  'Heartfelt and emotional', 'Prayerful and spiritual', 'Funny and playful',
  'Respectful and formal', 'Deeply appreciative', 'Short and sweet',
] as const

export const LENGTHS = ['Short', 'Medium', 'Long'] as const

export const MESSAGE_MAX = 3000
export const DETAILS_MAX = 800

export const MEDIA = {
  voice: {
    bucket: 'birthday-audio',
    maxSeconds: 180,
    maxBytes: 8 * 1024 * 1024,
    mimes: { 'audio/mp4': 'm4a', 'audio/webm': 'webm', 'audio/ogg': 'ogg' } as Record<string, string>,
  },
  video: {
    bucket: 'birthday-videos',
    maxSeconds: 90,
    maxBytes: 35 * 1024 * 1024,
    mimes: { 'video/mp4': 'mp4', 'video/webm': 'webm' } as Record<string, string>,
  },
} as const

export type MediaKind = keyof typeof MEDIA

/** Starts the stored name of a video that was uploaded from a file, so the dashboard can say so. */
export const FROM_FILE = 'file-'

// Strips control characters and invisible direction overrides, keeps line breaks
// and the joiners that emoji need.
const clean = (value: string) =>
  value
    .normalize('NFC')
    .replace(/\r\n?/g, '\n')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0009\u000B-\u001F\u007F-\u009F\u202A-\u202E\u2066-\u2069\uFEFF]/g, '')
    .replace(/\n{4,}/g, '\n\n\n')
    .trim()

const text = (min: number, max: number, tooShort: string) =>
  z.string().max(max * 2).transform(clean).pipe(z.string().min(min, tooShort).max(max, `Please keep this under ${max} characters.`))

export const nameField = text(2, 80, 'Please enter your full name.').transform((v) => v.replace(/\s+/g, ' '))
const relationshipField = z.string().max(60).transform(clean).optional().transform((v) => v || null)
// Hidden from people. Only automated form-fillers complete it.
const trap = z.string().max(200).optional()

export const messageSchema = z.object({
  name: nameField,
  relationship: relationshipField,
  message: text(2, MESSAGE_MAX, 'Please write a birthday message.'),
  website: trap,
})

export const mediaStartSchema = z.object({
  action: z.literal('start'),
  kind: z.enum(['voice', 'video']),
  name: nameField,
  relationship: relationshipField,
  mime: z.string().max(60),
  size: z.number().int().positive(),
  duration: z.number().positive(),
  source: z.literal('file').optional(),
  website: trap,
})

export const mediaCompleteSchema = z.object({
  action: z.literal('complete'),
  uploadId: z.uuid(),
})

export const aiSchema = z.object({
  relationship: z.enum(RELATIONSHIPS),
  tone: z.enum(TONES),
  length: z.enum(LENGTHS),
  details: z.string().max(DETAILS_MAX).transform(clean).optional().default(''),
})
