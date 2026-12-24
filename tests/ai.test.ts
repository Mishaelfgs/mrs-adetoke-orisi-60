import { createServer, type Server } from 'node:http'
import { afterAll, beforeAll, beforeEach, expect, test, vi } from 'vitest'

// The visitor limit needs a database, and is covered in api.test.ts.
vi.mock('../api/_lib/server.js', async (original) => ({ ...(await original<object>()), rateLimit: async () => {} }))

const MAIN = 'openai/gpt-oss-120b'
const BACKUP = 'openai/gpt-oss-20b'
const three = ['The first suggested message.', 'The second suggested message.', 'The third suggested message.']
type Reply = { status: number; messages?: string[]; retryAfter?: number; drop?: boolean; code?: string }
interface Asked { model: string; messages: { content: string }[]; response_format: { json_schema: { strict: boolean } } }

let groq: Server
let asked: Asked[] = []
let replies: Record<string, Reply> = {}
let POST: (request: Request) => Promise<Response>

beforeAll(async () => {
  groq = createServer(async (req, res) => {
    const chunks: Buffer[] = []
    for await (const c of req) chunks.push(c as Buffer)
    const body = JSON.parse(Buffer.concat(chunks).toString()) as Asked
    asked.push(body)
    const r = replies[body.model]
    if (r.drop) return req.socket.destroy()
    if (r.retryAfter) res.setHeader('retry-after', r.retryAfter)
    res.writeHead(r.status, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify(r.status === 200
      ? { choices: [{ message: { content: JSON.stringify(Object.fromEntries((r.messages ?? three).map((m, i) => [['first', 'second', 'third'][i], m]))) } }] }
      : { error: { message: 'internal provider detail', code: r.code ?? 'some_code' } }))
  }).listen(54996)
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterAll(() => { groq.close() })

beforeEach(async () => {
  asked = []
  replies = { [MAIN]: { status: 200 }, [BACKUP]: { status: 200 } }
  Object.assign(process.env, { GROQ_API_KEY: 'test-key', GROQ_BASE_URL: 'http://localhost:54996', GROQ_MODEL: '' })
  // A fresh copy each time, because the function remembers which models are resting.
  vi.resetModules()
  POST = (await import('../api/ai.js')).POST
})

const suggest = async (details = '') => {
  const r = await POST(new Request('http://localhost/api/ai', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ relationship: 'Niece', tone: 'Prayerful and spiritual', length: 'Short', details }),
  }))
  const text = await r.text()
  // Nothing about the provider may reach a visitor.
  expect(text).not.toMatch(/internal provider|some_code|test-key|groq|gpt-oss/i)
  return { status: r.status, body: JSON.parse(text) as { suggestions?: string[]; error?: string } }
}
const models = () => asked.map((a) => a.model)

test('the main model answers, and the backup is not used', async () => {
  expect(await suggest()).toEqual({ status: 200, body: { suggestions: three } })
  expect(models()).toEqual([MAIN])
  expect(asked[0].response_format.json_schema.strict).toBe(true)
})

test('a rate limit moves to the backup, then rests the main model until it is free', async () => {
  replies[MAIN] = { status: 429, retryAfter: 600 }
  expect((await suggest()).body.suggestions).toHaveLength(3)
  expect(models()).toEqual([MAIN, BACKUP])
  expect((await suggest()).status).toBe(200)
  expect(models()).toEqual([MAIN, BACKUP, BACKUP])

  const now = Date.now()
  const clock = vi.spyOn(Date, 'now').mockReturnValue(now + 601_000)
  replies[MAIN] = { status: 200 }
  expect((await suggest()).status).toBe(200)
  expect(models().at(-1)).toBe(MAIN)
  clock.mockRestore()
})

test.each([500, 502, 503, 504, 498])('a temporary %i moves to the backup', async (status) => {
  replies[MAIN] = { status }
  expect((await suggest()).status).toBe(200)
  expect(models()).toEqual([MAIN, BACKUP])
})

test('an answer the model failed to finish moves to the backup', async () => {
  replies[MAIN] = { status: 400, code: 'json_validate_failed' }
  expect((await suggest()).status).toBe(200)
  expect(models()).toEqual([MAIN, BACKUP])
})

test('a dropped connection moves to the backup', async () => {
  replies[MAIN] = { status: 200, drop: true }
  expect((await suggest()).status).toBe(200)
  expect(models()).toEqual([MAIN, BACKUP])
})

test('when both fail, each is asked once and the visitor sees a friendly message', async () => {
  replies = { [MAIN]: { status: 429, retryAfter: 600 }, [BACKUP]: { status: 503 } }
  const r = await suggest()
  expect(r.status).toBe(502)
  expect(r.body.error).toMatch(/busy.*write your own message/)
  expect(models()).toEqual([MAIN, BACKUP])
})

test.each([400, 401, 403, 404, 413, 422])('a permanent %i is never retried', async (status) => {
  replies[MAIN] = { status }
  const r = await suggest()
  expect(r.status).toBe(503)
  expect(r.body.error).toMatch(/not available.*write your own message/)
  expect(models()).toEqual([MAIN])
})

test('anything other than three messages is refused', async () => {
  replies[MAIN] = { status: 200, messages: three.slice(0, 2) }
  expect((await suggest()).status).toBe(502)
  expect(models()).toEqual([MAIN])
})

test('the model is told exactly what the visitor supplied, and when they supplied nothing', async () => {
  await suggest('She taught me to pray')
  await suggest('   ')
  const facts = asked.map((a) => JSON.parse(a.messages[1].content) as Record<string, unknown>)
  expect(facts[0]).toMatchObject({ relationship_to_her: 'Niece', address_her_as: 'Aunty', personal_details: 'She taught me to pray' })
  expect(facts[1].personal_details).toBeNull()
})
