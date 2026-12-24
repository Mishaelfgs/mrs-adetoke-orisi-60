// A small local stand-in for Supabase, for tests only. It runs the real
// migrations and access rules, and covers just the calls this app makes.
import { randomUUID } from 'node:crypto'
import { createServer } from 'node:http'
import { PGlite } from '@electric-sql/pglite'
import { migrations, stubs } from './stubs.ts'

export const ADMINS = [
  { id: '00000000-0000-0000-0000-000000000001', email: 'admin1@example.test' },
  { id: '00000000-0000-0000-0000-000000000002', email: 'admin2@example.test' },
]
export const PASSWORD = 'local-test-only'
export const SECRET = 'test-secret'

export async function startFake(port: number) {
  const db = new PGlite()
  await db.exec(stubs)
  for (const m of migrations) await db.exec(m)
  for (const a of ADMINS) {
    await db.query('insert into auth.users values ($1)', [a.id])
    await db.query('insert into administrators (user_id, email) values ($1, $2)', [a.id, a.email])
  }
  await db.exec('update celebration_settings set schedule_enabled = false')
  const files = new Map<string, { bytes: Buffer; type: string }>()
  const tokens = new Set<string>()
  const ident = (s: string) => '"' + s.replaceAll('"', '') + '"'
  const base = `http://localhost:${port}`

  const run = (auth: string, sql: string, params: unknown[] = []) =>
    db.transaction(async (tx) => {
      const token = auth.replace(/^Bearer /, '')
      let role = 'anon'
      if (token === SECRET) role = 'service_role'
      else if (token.split('.').length === 3) {
        role = 'authenticated'
        const { sub } = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString())
        await tx.query(`select set_config('test.uid', $1, true)`, [sub])
      }
      await tx.exec(`set local role ${role}`)
      return (await tx.query<Record<string, unknown>>(sql, params)).rows
    })

  const store = async (bucket: string, name: string, bytes: Buffer, type: string, auth: string) => {
    const [b] = (await db.query<{ file_size_limit: number; allowed_mime_types: string[] }>(
      'select * from storage.buckets where id = $1', [bucket])).rows
    if (bytes.length > b.file_size_limit) throw Object.assign(new Error('too large'), { status: 413 })
    if (!b.allowed_mime_types.includes(type)) throw Object.assign(new Error(`mime ${type} not allowed`), { status: 415 })
    if (files.has(`${bucket}/${name}`)) throw Object.assign(new Error('The resource already exists'), { status: 409 })
    await run(auth, 'insert into storage.objects (bucket_id, name) values ($1, $2)', [bucket, name])
    files.set(`${bucket}/${name}`, { bytes, type })
  }

  const server = createServer(async (req, res) => {
    const cors = {
      'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*, authorization',
      'Access-Control-Allow-Methods': '*', 'Access-Control-Expose-Headers': '*',
    }
    const send = (status: number, body?: unknown) => {
      res.writeHead(status, { ...cors, 'Content-Type': 'application/json' })
      res.end(body === undefined ? undefined : JSON.stringify(body))
    }
    if (req.method === 'OPTIONS') return send(200)
    const chunks: Buffer[] = []
    for await (const c of req) chunks.push(c as Buffer)
    const raw = Buffer.concat(chunks)
    const url = new URL(req.url!, base)
    const auth = String(req.headers.authorization ?? '')
    const type = String(req.headers['content-type'] ?? '')
    const body = () => (raw.length ? JSON.parse(raw.toString()) : {})
    const filePart = async () => {
      if (!type.startsWith('multipart/')) return { bytes: raw, type }
      const form = await new Response(raw, { headers: { 'Content-Type': type } }).formData()
      const file = [...form.values()].find((v) => typeof v !== 'string') as File
      return { bytes: Buffer.from(await file.arrayBuffer()), type: file.type }
    }
    try {
      const p = decodeURIComponent(url.pathname)
      let m: RegExpMatchArray | null

      // ---- auth
      if (p === '/auth/v1/token') {
        const input = body()
        const user = ADMINS.find((a) => a.email === input.email)
        if (!user || input.password !== PASSWORD) {
          return send(400, { code: 'invalid_credentials', error_code: 'invalid_credentials', msg: 'Invalid login credentials' })
        }
        const enc = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url')
        const exp = Math.floor(Date.now() / 1000) + 3600
        return send(200, {
          access_token: `${enc({ alg: 'HS256', typ: 'JWT' })}.${enc({ sub: user.id, exp })}.${enc('test')}`,
          refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: exp,
          user: { id: user.id, email: user.email, aud: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '' },
        })
      }
      if (p === '/auth/v1/logout') return send(204)
      if (p === '/auth/v1/user') {
        const { sub } = JSON.parse(Buffer.from(auth.split('.')[1], 'base64url').toString())
        return send(200, { id: sub, email: ADMINS.find((a) => a.id === sub)?.email, app_metadata: {}, user_metadata: {}, aud: 'authenticated', created_at: '' })
      }

      // ---- storage
      if ((m = p.match(/^\/storage\/v1\/object\/upload\/sign\/([^/]+)\/(.+)$/))) {
        if (req.method === 'POST') {
          if (auth !== `Bearer ${SECRET}`) return send(403, { message: 'denied' })
          const token = randomUUID()
          tokens.add(token)
          return send(200, { url: `/object/upload/sign/${m[1]}/${m[2]}?token=${token}` })
        }
        if (!tokens.delete(url.searchParams.get('token') ?? '')) return send(400, { message: 'bad token' })
        const f = await filePart()
        await store(m[1], m[2], f.bytes, f.type, `Bearer ${SECRET}`)
        return send(200, { Key: m[2] })
      }
      if ((m = p.match(/^\/storage\/v1\/object\/info\/([^/]+)\/(.+)$/))) {
        const f = files.get(`${m[1]}/${m[2]}`)
        return f ? send(200, { name: m[2], size: f.bytes.length, content_type: f.type }) : send(404, { message: 'not found' })
      }
      if ((m = p.match(/^\/storage\/v1\/object\/(sign|public)\/([^/]+)\/(.+)$/))) {
        const key = `${m[2]}/${m[3]}`
        if (m[1] === 'sign' && req.method === 'POST') {
          const seen = await run(auth, 'select 1 from storage.objects where bucket_id = $1 and name = $2', [m[2], m[3]])
          if (!seen.length) return send(400, { message: 'Object not found' })
          const token = randomUUID()
          tokens.add(token)
          return send(200, { signedURL: `/object/sign/${key}?token=${token}` })
        }
        const f = files.get(key)
        const ok = m[1] === 'public' ? m[2] === 'birthday-gallery' : tokens.has(url.searchParams.get('token') ?? '')
        if (!f || !ok) return send(400, { message: 'denied' })
        const range = req.headers.range?.match(/bytes=(\d+)-(\d*)/)
        const from = range ? Number(range[1]) : 0
        const to = range?.[2] ? Math.min(Number(range[2]), f.bytes.length - 1) : f.bytes.length - 1
        const download = url.searchParams.get('download')
        res.writeHead(range ? 206 : 200, {
          ...cors, 'Content-Type': f.type, 'Content-Length': to - from + 1, 'Accept-Ranges': 'bytes',
          ...(range ? { 'Content-Range': `bytes ${from}-${to}/${f.bytes.length}` } : {}),
          ...(download !== null ? { 'Content-Disposition': `attachment; filename="${download}"` } : {}),
        })
        return res.end(f.bytes.subarray(from, to + 1))
      }
      if (req.method === 'DELETE' && (m = p.match(/^\/storage\/v1\/object\/([^/]+)$/))) {
        const gone = await run(auth, 'delete from storage.objects where bucket_id = $1 and name = any($2) returning name',
          [m[1], body().prefixes])
        for (const g of gone) files.delete(`${m[1]}/${g.name}`)
        return send(200, gone)
      }
      if (req.method === 'POST' && (m = p.match(/^\/storage\/v1\/object\/([^/]+)\/(.+)$/))) {
        const f = await filePart()
        await store(m[1], m[2], f.bytes, f.type, auth)
        return send(200, { Id: randomUUID(), Key: `${m[1]}/${m[2]}` })
      }

      // ---- database
      if ((m = p.match(/^\/rest\/v1\/rpc\/(\w+)$/))) {
        const args = Object.entries(body())
        const [row] = await run(auth, `select ${ident(m[1])}(${args.map(([k], i) => `${ident(k)} => $${i + 1}`).join(', ')}) r`,
          args.map(([, v]) => v))
        return send(200, row.r === '' ? null : row.r)
      }
      if ((m = p.match(/^\/rest\/v1\/(\w+)$/))) {
        const table = ident(m[1])
        const params: unknown[] = []
        const arg = (v: unknown) => `$${params.push(v)}`
        const cols = (url.searchParams.get('select') ?? '*').split(',').map((c) => (c === '*' ? '*' : ident(c))).join(', ')
        const where = () => {
          const parts = [...url.searchParams].filter(([, v]) => v.startsWith('eq.')).map(([k, v]) => `${ident(k)}::text = ${arg(v.slice(3))}`)
          return parts.length ? ` where ${parts.join(' and ')}` : ''
        }
        const returning = String(req.headers.prefer ?? '').includes('return=representation') ? ` returning ${cols}` : ''
        let sql = ''
        if (req.method === 'GET') {
          const order = url.searchParams.get('order')
          sql = `select ${cols} from ${table}${where()}`
          if (order) sql += ` order by ${order.split(',').map((o) => `${ident(o.split('.')[0])} ${o.includes('.desc') ? 'desc' : 'asc'}`).join(', ')}`
        } else if (req.method === 'POST') {
          const entries = Object.entries(body())
          sql = `insert into ${table} (${entries.map(([k]) => ident(k)).join(', ')}) values (${entries.map(([, v]) => arg(v)).join(', ')})${returning}`
        } else if (req.method === 'PATCH') {
          sql = `update ${table} set ${Object.entries(body()).map(([k, v]) => `${ident(k)} = ${arg(v)}`).join(', ')}${where()}${returning}`
        } else {
          sql = `delete from ${table}${where()}${returning}`
        }
        const rows = await run(auth, sql, params)
        if (String(req.headers.accept).includes('pgrst.object')) {
          return rows.length === 1 ? send(200, rows[0]) : send(406, { code: 'PGRST116', details: 'The result contains 0 rows', message: '' })
        }
        return req.method === 'GET' || returning ? send(200, rows) : send(204)
      }
      send(404, { message: `Not covered: ${req.method} ${p}` })
    } catch (error) {
      const e = error as Error & { status?: number; code?: string }
      send(e.status ?? 400, { message: e.message, code: e.code ?? '' })
    }
  })
  await new Promise<void>((resolve) => server.listen(port, resolve))
  return { db, files, close: async () => { server.closeAllConnections(); server.close(); await db.close() } }
}

if (import.meta.main) {
  await startFake(54999)
  console.log('Local Supabase stand-in on http://localhost:54999')
}
