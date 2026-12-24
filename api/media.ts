import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { FROM_FILE, MEDIA, mediaCompleteSchema, mediaStartSchema } from './_lib/contract.js'
import { db, handle, HttpError, json, rateLimit, readBody } from './_lib/server.js'

const bodySchema = z.discriminatedUnion('action', [mediaStartSchema, mediaCompleteSchema])

// Uploads go straight to private storage, in three steps:
//   start -> browser uploads with a one-time URL -> complete (checked here)
export const POST = handle(async (request) => {
  const body = await readBody(request, bodySchema)
  return body.action === 'start' ? start(request, body) : complete(body.uploadId)
})

async function start(request: Request, input: z.output<typeof mediaStartSchema>) {
  if (input.website) throw new HttpError(400, 'Please check the form.')
  const rules = MEDIA[input.kind]
  const extension = rules.mimes[input.mime]
  if (!extension) throw new HttpError(400, 'This recording format is not supported. Please try another browser.')
  if (input.size > rules.maxBytes) throw new HttpError(413, 'This recording is too large. Please record a shorter one.')
  if (input.duration > rules.maxSeconds + 4) throw new HttpError(400, 'This recording is too long.')
  await rateLimit(request, input.kind, 20, input.kind === 'video' ? 300 : 600)

  const path = `${input.source === 'file' ? FROM_FILE : ''}${randomUUID()}.${extension}`
  const { data: ticket, error } = await db().from('media_uploads').insert({
    kind: input.kind,
    contributor_name: input.name,
    relationship: input.relationship,
    storage_path: path,
    mime_type: input.mime,
    duration_seconds: Math.max(1, Math.round(input.duration)),
  }).select('id').single()
  if (error) throw error
  const signed = await db().storage.from(rules.bucket).createSignedUploadUrl(path)
  if (signed.error) throw signed.error
  return json({ uploadId: ticket.id, uploadUrl: signed.data.signedUrl }, 201)
}

/** Checks the file's first bytes, because a declared type can be wrong. */
function looksLike(mime: string, b: Uint8Array) {
  const ascii = (from: number, to: number) => String.fromCharCode(...b.slice(from, to))
  if (mime.endsWith('/mp4')) return ascii(4, 8) === 'ftyp'
  if (mime.endsWith('/ogg')) return ascii(0, 4) === 'OggS'
  return b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3
}

async function firstBytes(url: string) {
  const response = await fetch(url, { headers: { Range: 'bytes=0-15' } })
  if (!response.ok || !response.body) throw new Error(`Could not read upload: ${response.status}`)
  const reader = response.body.getReader()
  const { value } = await reader.read()
  await reader.cancel()
  return value ?? new Uint8Array()
}

async function complete(uploadId: string) {
  const { data: ticket, error } = await db().from('media_uploads').select('*').eq('id', uploadId).maybeSingle()
  if (error) throw error
  if (!ticket) throw new HttpError(404, 'We could not find this recording. Please send it again.')
  // A retry after a dropped connection should look like success.
  if (ticket.completed_at) return json({ ok: true })
  const expired = new HttpError(410, 'This upload has expired. Please send your recording again.')
  if (Date.parse(ticket.expires_at) <= Date.now()) throw expired

  const rules = MEDIA[ticket.kind as keyof typeof MEDIA]
  const bucket = db().storage.from(rules.bucket)
  const info = await bucket.info(ticket.storage_path)
  if (info.error || !info.data) {
    // A new link to the same path, so a retry continues this upload instead of starting another.
    const again = await bucket.createSignedUploadUrl(ticket.storage_path)
    if (again.error) throw again.error
    return json({ error: 'The upload did not finish. Please send it again.', uploadUrl: again.data.signedUrl }, 409)
  }
  const signed = await bucket.createSignedUrl(ticket.storage_path, 60)
  if (signed.error) throw signed.error
  const size = info.data.size ?? 0
  if (size <= 0 || size > rules.maxBytes || !looksLike(ticket.mime_type, await firstBytes(signed.data.signedUrl))) {
    await bucket.remove([ticket.storage_path])
    throw new HttpError(400, 'This recording could not be read. Please record it again.')
  }
  const done = await db().rpc('complete_media_upload', { p_upload: uploadId, p_size: size })
  if (done.error) {
    // The database completes each upload once. If another request got there first, this one succeeded too.
    const now = await db().from('media_uploads').select('completed_at').eq('id', uploadId).maybeSingle()
    if (now.data?.completed_at) return json({ ok: true })
    if (done.error.code === 'P0001') throw expired
    throw done.error
  }
  return json({ ok: true }, 201)
}

const querySchema = z.object({ kind: z.enum(['voice', 'video']), id: z.uuid() })

/** Gives a ten-minute link to one approved recording, only after the reveal. */
export const GET = handle(async (request) => {
  const query = querySchema.safeParse(Object.fromEntries(new URL(request.url, 'http://localhost').searchParams))
  if (!query.success) throw new HttpError(400, 'Unsupported request.')
  const { kind, id } = query.data
  const missing = new HttpError(404, 'This tribute is not available.')
  const revealed = await db().rpc('is_revealed')
  if (revealed.error) throw revealed.error
  if (!revealed.data) throw missing
  const { data, error } = await db().from(`${kind}_messages`).select('storage_path')
    .eq('id', id).eq('status', 'approved').maybeSingle()
  if (error) throw error
  if (!data) throw missing
  const signed = await db().storage.from(MEDIA[kind].bucket).createSignedUrl(data.storage_path, 600)
  if (signed.error) throw signed.error
  return json({ url: signed.data.signedUrl })
})
