import { PGlite } from '@electric-sql/pglite'
import { afterEach, beforeAll, beforeEach, expect, test } from 'vitest'
import { migrations, stubs } from './stubs.ts'

// Runs the real migrations in an embedded Postgres. Only the parts Supabase
// provides (auth, storage, roles) are stubbed. pg_cron needs a real project.
const ADMIN = '00000000-0000-0000-0000-000000000001'
const ADMIN2 = '00000000-0000-0000-0000-000000000002'
const OUTSIDER = '00000000-0000-0000-0000-000000000003'

let template: PGlite
let db: PGlite

async function as<T = Record<string, unknown>>(role: string, query: string, uid = '') {
  return db.transaction(async (tx) => {
    await tx.query(`select set_config('test.uid', $1, true)`, [uid])
    await tx.exec(`set local role ${role}`)
    return (await tx.query<T>(query)).rows
  })
}
const visitor = (q: string) => as('anon', q)
const admin = (q: string) => as('authenticated', q, ADMIN)
const outsider = (q: string) => as('authenticated', q, OUTSIDER)

beforeAll(async () => {
  const db = (template = new PGlite())
  await db.exec(stubs)
  for (const m of migrations) await db.exec(m)
  await db.exec(`
    insert into auth.users values ('${ADMIN}'), ('${ADMIN2}'), ('${OUTSIDER}');
    insert into administrators (user_id, email) values ('${ADMIN}', 'a@x.test'), ('${ADMIN2}', 'b@x.test');
    update celebration_settings set schedule_enabled = false;
    insert into birthday_messages (contributor_name, message, status) values
      ('Approved', 'Happy birthday', 'approved'), ('Pending', 'Happy birthday', 'pending');
    insert into voice_messages (contributor_name, storage_path, mime_type, size_bytes, duration_seconds, status)
      values ('Approved', 'a.webm', 'audio/webm', 10, 5, 'approved');
    insert into video_messages (contributor_name, storage_path, mime_type, size_bytes, duration_seconds, status)
      values ('Approved', 'v.mp4', 'video/mp4', 10, 5, 'approved');
    insert into storage.objects (bucket_id, name) values ('birthday-videos', 'v.mp4');
  `)
}, 60_000)

// Migrate once, then give every test its own copy.
beforeEach(async () => {
  db = (await template.clone()) as PGlite
}, 30_000)
afterEach(() => db.close())

test('the seeded schedule is midnight in Lagos', async () => {
  const { rows } = await db.query<{ t: string }>(
    `select to_char(scheduled_for at time zone 'UTC', 'YYYY-MM-DD HH24:MI') t from celebration_settings`)
  expect(rows[0].t).toBe('2026-12-24 23:00')
})

test('visitors see nothing before the reveal, approved only after, nothing once reversed', async () => {
  for (const t of ['birthday_messages', 'voice_messages', 'video_messages'])
    expect(await visitor(`select * from ${t}`)).toHaveLength(0)
  await admin('select set_reveal(true)')
  for (const t of ['birthday_messages', 'voice_messages', 'video_messages'])
    expect(await visitor(`select contributor_name from ${t}`)).toEqual([{ contributor_name: 'Approved' }])
  expect(await visitor('select * from storage.objects')).toHaveLength(0)
  await admin('select set_reveal(false)')
  expect(await visitor('select * from birthday_messages')).toHaveLength(0)
})

test('visitors and signed-in outsiders cannot write or administer', async () => {
  for (const who of [visitor, outsider]) {
    await expect(who(`insert into birthday_messages (contributor_name, message) values ('Xx', 'Hello')`)).rejects.toThrow()
    await expect(who('select set_reveal(true)')).rejects.toThrow()
    await expect(who(`select set_reveal_schedule(true, '2030-01-01', 'Africa/Lagos')`)).rejects.toThrow()
    await expect(who('update celebration_settings set is_revealed = true')).rejects.toThrow()
    await expect(who(`insert into administrators (user_id, email) values ('${OUTSIDER}', 'c@x.test')`)).rejects.toThrow()
    await expect(who('select run_scheduled_reveal()')).rejects.toThrow()
    await expect(who('select * from media_uploads')).rejects.toThrow()
    await expect(who('select * from rate_limits')).rejects.toThrow()
  }
  expect(await outsider('select * from birthday_messages')).toHaveLength(0)
  expect(await outsider('select * from administrators')).toHaveLength(0)
  expect(await outsider(`update birthday_messages set status = 'approved' returning id`)).toHaveLength(0)
  expect(await outsider('delete from birthday_messages returning id')).toHaveLength(0)
  expect(await outsider('select * from storage.objects')).toHaveLength(0)
})

test('admins can review and delete but not rewrite a message', async () => {
  expect(await admin('select * from birthday_messages')).toHaveLength(2)
  const rows = await admin(`update birthday_messages set status = 'approved'
    where contributor_name = 'Pending' returning reviewed_by, reviewed_at`)
  expect(rows[0].reviewed_by).toBeTruthy()
  await expect(admin(`update birthday_messages set message = 'changed'`)).rejects.toThrow()
  expect(await admin('delete from voice_messages returning id')).toHaveLength(1)
  expect(await admin('select * from storage.objects')).toHaveLength(1)
})

test('a third administrator is refused', async () => {
  await expect(db.query(`insert into administrators (user_id, email) values ('${OUTSIDER}', 'c@x.test')`))
    .rejects.toThrow('Only two administrators')
})

test('the schedule reveals on time even before the job runs, and reversing sticks', async () => {
  await expect(admin(`select set_reveal_schedule(true, '2020-01-01', 'Africa/Lagos')`)).rejects.toThrow('future')
  await admin(`select set_reveal_schedule(true, '2030-06-01 09:00', 'Europe/London')`)
  const [s] = (await db.query<{ t: string }>(
    `select to_char(scheduled_for at time zone 'UTC', 'HH24:MI') t from celebration_settings`)).rows
  expect(s.t).toBe('08:00')
  expect(await visitor('select is_revealed() r')).toEqual([{ r: false }])

  await db.exec(`update celebration_settings set scheduled_for = now() - interval '1 second'`)
  expect(await visitor('select is_revealed() r')).toEqual([{ r: true }])
  await db.exec('select run_scheduled_reveal()')
  const { rows } = await db.query('select is_revealed, schedule_enabled from celebration_settings')
  expect(rows).toEqual([{ is_revealed: true, schedule_enabled: false }])

  await admin('select set_reveal(false)')
  await db.exec('select run_scheduled_reveal()')
  expect(await visitor('select is_revealed() r')).toEqual([{ r: false }])
})

test('rate limit and one-time upload completion', async () => {
  const hit = async () => (await as<{ r: boolean }>('service_role', `select hit_rate_limit('k', 2, 86400) r`))[0].r
  expect([await hit(), await hit(), await hit()]).toEqual([true, true, false])
  const [{ id }] = (await db.query<{ id: string }>(`insert into media_uploads
    (kind, contributor_name, storage_path, mime_type, duration_seconds)
    values ('video', 'Someone', 'new.mp4', 'video/mp4', 12) returning id`)).rows
  await as('service_role', `select complete_media_upload('${id}', 500)`)
  await expect(as('service_role', `select complete_media_upload('${id}', 500)`)).rejects.toThrow()
  expect(await admin(`select * from video_messages where storage_path = 'new.mp4' and status = 'pending'`)).toHaveLength(1)
})
