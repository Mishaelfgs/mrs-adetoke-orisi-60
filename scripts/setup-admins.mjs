// Creates the two administrator accounts. Run it yourself, on your own computer:
//   npm run setup:admins -- first@example.com second@example.com
// Each new account gets a random password, shown once.
import { randomBytes } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'

const { VITE_SUPABASE_URL: url, SUPABASE_SECRET_KEY: key } = process.env
const emails = process.argv.slice(2).map((e) => e.trim().toLowerCase())
if (!url || !key) fail('Set VITE_SUPABASE_URL and SUPABASE_SECRET_KEY in .env.local first.')
if (!emails.length || emails.length > 2 || emails.some((e) => !/^\S+@\S+\.\S+$/.test(e))) {
  fail('Usage: npm run setup:admins -- first@example.com second@example.com')
}
function fail(message) {
  console.error(message)
  process.exit(1)
}

const db = createClient(url, key, { auth: { persistSession: false } })
const { data: existing, error } = await db.from('administrators').select('email')
if (error) fail(`Could not read administrators. Have you run the migrations? ${error.message}`)

for (const email of emails) {
  if (existing.some((a) => a.email === email)) {
    console.log(`${email} is already an administrator.`)
    continue
  }
  const password = randomBytes(12).toString('base64url')
  const created = await db.auth.admin.createUser({ email, password, email_confirm: true })
  if (created.error) fail(`${email}: ${created.error.message}`)
  const added = await db.from('administrators').insert({ user_id: created.data.user.id, email })
  if (added.error) {
    await db.auth.admin.deleteUser(created.data.user.id)
    fail(`${email}: ${added.error.message}`)
  }
  console.log(`\nCreated ${email}\nTemporary password: ${password}\nSign in at /admin and change it under Account.`)
}
