import { createHash } from 'node:crypto'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { z } from 'zod'

export class HttpError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })

let client: SupabaseClient | undefined
export function db(): SupabaseClient {
  const url = process.env.VITE_SUPABASE_URL
  const key = process.env.SUPABASE_SECRET_KEY
  if (!url || !key) {
    console.error('VITE_SUPABASE_URL or SUPABASE_SECRET_KEY is missing')
    throw new HttpError(503, 'This feature is not set up yet. Please try again later.')
  }
  client ??= createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
  return client
}

/** Wraps a handler so callers get a friendly message and details stay in the logs. */
export const handle = (fn: (request: Request) => Promise<Response>) => async (request: Request) => {
  try {
    return await fn(request)
  } catch (error) {
    if (error instanceof HttpError) return json({ error: error.message }, error.status)
    console.error(error)
    return json({ error: 'Something went wrong on our side. Please try again.' }, 500)
  }
}

export async function readBody<T extends z.ZodType>(request: Request, schema: T): Promise<z.output<T>> {
  if (!request.headers.get('content-type')?.includes('application/json')) {
    throw new HttpError(415, 'Unsupported request.')
  }
  const raw = await request.text()
  if (raw.length > 20_000) throw new HttpError(413, 'That is too long. Please shorten it.')
  let body: unknown
  try {
    body = JSON.parse(raw)
  } catch {
    throw new HttpError(400, 'Unsupported request.')
  }
  const result = schema.safeParse(body)
  if (!result.success) throw new HttpError(400, result.error.issues[0]?.message ?? 'Please check the form.')
  return result.data
}

/**
 * Limits are generous on purpose: a whole party, or many phones on one mobile
 * network, can share a single address.
 */
export async function rateLimit(request: Request, name: string, perHour: number, sitePerDay: number) {
  const ip = request.headers.get('x-real-ip') ?? request.headers.get('x-forwarded-for')?.split(',')[0] ?? 'unknown'
  const salt = process.env.RATE_LIMIT_SALT
  if (!salt) {
    console.error('RATE_LIMIT_SALT is missing')
    throw new HttpError(503, 'This feature is not set up yet. Please try again later.')
  }
  const visitor = createHash('sha256').update(`${salt}:${ip.trim()}`).digest('hex').slice(0, 32)
  const check = async (key: string, max: number, seconds: number) => {
    const { data, error } = await db().rpc('hit_rate_limit', { p_key: key, p_max: max, p_window_seconds: seconds })
    if (error) throw error
    if (!data) throw new HttpError(429, 'We have received a lot from this connection. Please try again in a little while.')
  }
  await check(`${name}:${visitor}`, perHour, 3600)
  await check(`${name}:site`, sitePerDay, 86_400)
}
