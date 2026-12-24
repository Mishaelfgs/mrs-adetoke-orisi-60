import { afterAll, beforeAll, expect, test } from 'vitest'
import { GET, POST as media } from '../api/media.js'
import { POST as messages } from '../api/messages.js'
import { SECRET, startFake } from './fake-supabase.ts'

let fake: Awaited<ReturnType<typeof startFake>>
beforeAll(async () => {
  process.env.VITE_SUPABASE_URL = 'http://localhost:54998'
  process.env.SUPABASE_SECRET_KEY = SECRET
  process.env.RATE_LIMIT_SALT = 'test'
  fake = await startFake(54998)
}, 60_000)
afterAll(() => fake.close())

const call = async (fn: (r: Request) => Promise<Response>, body: unknown, ip = '1.1.1.1') => {
  const r = await fn(new Request('http://localhost/api', {
    method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json', 'x-real-ip': ip },
  }))
  return { status: r.status, body: await r.json() }
}
const start = (extra = {}) => call(media, {
  action: 'start', kind: 'video', name: 'Test Person', mime: 'video/webm', size: 20, duration: 5, ...extra })
const upload = (url: string, bytes: number[]) => {
  const form = new FormData()
  form.append('', new Blob([new Uint8Array(bytes)], { type: 'video/webm' }))
  return fetch(url, { method: 'PUT', body: form })
}
const WEBM = [0x1a, 0x45, 0xdf, 0xa3, 1, 2, 3, 4]
const play = async (id: string) => {
  const r = await GET(new Request(`http://localhost/api/media?kind=video&id=${id}`))
  return { status: r.status, body: await r.json() }
}

test('messages are validated, cleaned and stored as pending', async () => {
  expect((await call(messages, { name: 'A', message: 'Hello' })).status).toBe(400)
  expect((await call(messages, { name: 'Test Person', message: '  ' })).status).toBe(400)
  expect((await call(messages, { name: 'Test Person', message: 'x'.repeat(3001) })).status).toBe(400)
  expect((await call(messages, { name: 'Test Person', message: 'http://a.b http://c.d' })).status).toBe(400)
  expect((await call(messages, { name: 'Bot Person', message: 'Buy now', website: 'x' })).status).toBe(200)
  expect((await call(messages, { name: 'Test  Person', message: 'Happy\u0000 birthday 👩‍👧\nMa', status: 'approved' })).status).toBe(201)
  const { rows } = await fake.db.query('select contributor_name, message, status from birthday_messages')
  expect(rows).toEqual([{ contributor_name: 'Test Person', message: 'Happy birthday 👩‍👧\nMa', status: 'pending' }])
})

test('one address is slowed down without blocking others', async () => {
  const body = { name: 'Test Person', message: 'Hello' }
  let last = 0
  for (let i = 0; i < 41; i++) last = (await call(messages, body, '9.9.9.9')).status
  expect(last).toBe(429)
  expect((await call(messages, body, '8.8.8.8')).status).toBe(201)
})

test('recordings: refused when wrong, private until approved and revealed', async () => {
  expect((await start({ mime: 'text/html' })).status).toBe(400)
  expect((await start({ size: 99e6 })).status).toBe(413)
  expect((await start({ duration: 200 })).status).toBe(400)

  const unfinished = await start()
  expect((await call(media, { action: 'complete', uploadId: unfinished.body.uploadId })).status).toBe(409)
  const bad = await start()
  expect((await upload(bad.body.uploadUrl, [60, 104, 116, 109, 108])).ok).toBe(true)
  expect((await call(media, { action: 'complete', uploadId: bad.body.uploadId })).status).toBe(400)
  expect(fake.files.size).toBe(0)

  const good = await start()
  expect((await upload(good.body.uploadUrl, WEBM)).ok).toBe(true)
  const done = { action: 'complete', uploadId: good.body.uploadId }
  expect((await call(media, done)).status).toBe(201)
  expect((await call(media, done)).status).toBe(200)
  const { rows } = await fake.db.query<{ id: string; status: string }>('select id, status from video_messages')
  expect(rows).toHaveLength(1)
  expect(rows[0].status).toBe('pending')

  const id = rows[0].id
  expect((await play(id)).status).toBe(404)
  await fake.db.exec('update celebration_settings set is_revealed = true')
  expect((await play(id)).status).toBe(404)
  await fake.db.exec(`update video_messages set status = 'approved'`)
  const ok = await play(id)
  expect(ok.status).toBe(200)
  expect((await fetch(ok.body.url)).status).toBe(200)
  await fake.db.exec('update celebration_settings set is_revealed = false')
  expect((await play(id)).status).toBe(404)
})

const complete = (uploadId: string) => call(media, { action: 'complete', uploadId })
const count = async (table: string, path: string) =>
  (await fake.db.query(`select 1 from ${table} where storage_path = $1`, [path])).rows.length
const pathOf = async (id: string) =>
  (await fake.db.query<{ storage_path: string }>('select storage_path from media_uploads where id = $1', [id])).rows[0].storage_path

test('a retry continues the same upload and can only create one tribute', async () => {
  const { body: { uploadId, uploadUrl } } = await start()
  const path = await pathOf(uploadId)
  const missing = await complete(uploadId)
  expect(missing.status).toBe(409)
  expect(new URL(missing.body.uploadUrl).pathname).toBe(new URL(uploadUrl).pathname)
  expect((await upload(missing.body.uploadUrl, WEBM)).ok).toBe(true)
  // The first link arrives late: storage must refuse to overwrite.
  expect((await upload(uploadUrl, WEBM)).ok).toBe(false)

  const results = await Promise.all([1, 2, 3, 4].map(() => complete(uploadId)))
  expect(results.every((r) => r.status < 300 && r.body.ok)).toBe(true)
  expect((await complete(uploadId)).body).toEqual({ ok: true })
  expect(await count('video_messages', path)).toBe(1)
})

test('an expired upload can never be completed, but a finished one still reports success', async () => {
  const late = (await start()).body
  await upload(late.uploadUrl, WEBM)
  const done = (await start()).body
  await upload(done.uploadUrl, WEBM)
  expect((await complete(done.uploadId)).status).toBe(201)
  await fake.db.query(`update media_uploads set expires_at = now() - interval '1 minute' where id = any($1)`, [[late.uploadId, done.uploadId]])
  expect((await complete(late.uploadId)).status).toBe(410)
  expect(await count('video_messages', await pathOf(late.uploadId))).toBe(0)
  expect((await complete(done.uploadId)).status).toBe(200)
})
