// Whole-journey test in Chrome with a simulated camera and microphone.
//   npm run test:e2e [folder for screenshots and the saved video]
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { join } from 'node:path'
import { chromium, type BrowserContextOptions, type Page } from 'playwright-core'
import { ADMINS, PASSWORD, SECRET, startFake } from './fake-supabase.ts'
import { serveBuild } from './serve-build.ts'

const out = process.argv[2] ?? 'test-results'
mkdirSync(out, { recursive: true })
const shot = (page: Page, name: string, fullPage = false) => page.screenshot({ path: join(out, `${name}.png`), fullPage })

let groqRequest: { model: string; messages: { content: string }[] } | undefined
const groq = createServer(async (req, res) => {
  const chunks: Buffer[] = []
  for await (const c of req) chunks.push(c as Buffer)
  groqRequest = JSON.parse(Buffer.concat(chunks).toString())
  const messages = { first: 'First suggested message.', second: 'Second suggested message.', third: 'Third suggested message.' }
  res.setHeader('Content-Type', 'application/json')
  res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(messages) } }] }))
}).listen(54997)

Object.assign(process.env, {
  VITE_SUPABASE_URL: 'http://localhost:54999', VITE_SUPABASE_PUBLISHABLE_KEY: 'test-publishable', SUPABASE_SECRET_KEY: SECRET,
  GROQ_API_KEY: 'test', GROQ_BASE_URL: 'http://localhost:54997', GROQ_MODEL: '', RATE_LIMIT_SALT: 'test',
})
const [fake, site, browser] = await Promise.all([
  startFake(54999),
  serveBuild(5199, join(out, 'dist'), 'http://localhost:54999'),
  chromium.launch({ channel: 'chrome', args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required'] }),
])
// Two gallery photographs for the slideshow test. Removed before the admin test adds its own.
const pixel = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M/wHwAEBgIApD5fRAAAAABJRU5ErkJggg==', 'base64')
for (const n of [1, 2]) {
  fake.files.set(`birthday-gallery/seed${n}.png`, { bytes: pixel, type: 'image/png' })
  await fake.db.query('insert into gallery_images (storage_path, caption, sort_order) values ($1, $2, $3)', [`seed${n}.png`, `Seed photo ${n}`, n])
}
const base = 'http://localhost:5199'
const problems: string[] = []
const open = async (path: string, options: BrowserContextOptions = {}) => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 850 }, ...options })
  context.setDefaultTimeout(10_000)
  const page = await context.newPage()
  page.on('pageerror', (e) => problems.push(`${path}: ${e.message}`))
  page.on('console', (m) => { if (m.type() === 'error') problems.push(`${path}: ${m.text()}`) })
  await page.goto(base + path)
  return page
}
const phone = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }
const media = { permissions: ['camera', 'microphone'] }
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name })

async function written() {
  const page = await open('/message?help=1', phone)
  await page.getByLabel('You are her…').selectOption('Niece')
  await page.getByLabel(/What makes/).fill('She taught me to pray')
  await button(page, 'Suggest messages').click()
  await page.getByText('Second suggested message.').waitFor()
  await shot(page, 'phone-helper')
  await button(page, 'Use this message').nth(1).click()
  const box = page.getByLabel('Your birthday message')
  assert.equal(await box.inputValue(), 'Second suggested message.')
  await box.fill('Second suggested message, edited by me.')
  await page.getByLabel('Your full name').fill('Written Tester')
  await button(page, 'Preview').click()
  await page.getByRole('dialog').getByText('Written Tester').waitFor()
  await shot(page, 'phone-preview')
  await page.getByRole('dialog').getByRole('button', { name: 'Send my message' }).click()
  await page.getByText('have been safely delivered').waitFor()
  assert.equal(groqRequest?.model, 'openai/gpt-oss-120b')
  assert.match(groqRequest.messages[1].content, /Niece.*She taught me to pray/)
}

async function voice() {
  const page = await open('/voice', media)
  await button(page, 'Turn on my microphone').click()
  await button(page, 'Start recording').click()
  await button(page, 'Play music').click()
  await button(page, 'Off while recording').waitFor()
  assert.ok(await page.evaluate(() => [...document.querySelectorAll('audio')].every((a) => a.paused)))
  await page.getByText(/0:0[2-9]/).waitFor()
  await button(page, 'Pause').click()
  const held = await page.getByRole('timer').innerText()
  await page.waitForTimeout(1500)
  assert.equal(await page.getByRole('timer').innerText(), held)
  await button(page, 'Continue').click()
  await page.getByText(/0:0[3-9]/).waitFor()
  await button(page, 'Stop').click()
  await button(page, 'Record again').click()
  await button(page, 'Start recording').click()
  await page.getByText(/0:0[2-9]/).waitFor()
  await shot(page, 'voice')
  await button(page, 'Stop').click()
  await button(page, 'Delete').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click()
  await button(page, 'Turn on my microphone').click()
  await button(page, 'Start recording').click()
  await page.getByText(/0:0[2-9]/).waitFor()
  await button(page, 'Stop').click()
  // The music and the guest's own recording never play together.
  await button(page, 'Play music').click()
  await button(page, 'Pause music').waitFor()
  await page.locator('main audio').evaluate((a: HTMLAudioElement) => a.play())
  await button(page, 'Play music').waitFor()
  await button(page, 'Play music').click()
  await button(page, 'Pause music').waitFor()
  assert.ok(await page.locator('main audio').evaluate((a: HTMLAudioElement) => a.paused))
  await button(page, 'Pause music').click()
  await page.getByLabel('Your full name').fill('Voice Tester')
  await button(page, 'Send my voice message').click()
  await page.getByText('have been safely delivered').waitFor()
}

async function video() {
  const page = await open('/video', { ...media, ...phone })
  await button(page, 'Turn on my camera').click()
  await button(page, 'Start recording').click()
  await page.getByText(/0:0[4-9]/).waitFor()
  await shot(page, 'phone-video')
  // Jump the page's clock forward to reach the 90-second limit quickly.
  await page.evaluate(() => {
    const real = performance.now.bind(performance)
    performance.now = () => real() + 84000
  })
  await page.getByText('You reached the time limit').waitFor()
  const player = page.locator('video[controls]')
  await player.evaluate((v: HTMLVideoElement) => v.play())
  await page.waitForFunction(() => document.querySelector<HTMLVideoElement>('video[controls]')!.currentTime > 0.5)
  await page.getByLabel('Your full name').fill('Video Tester')
  await button(page, 'Send my video message').click()
  await page.getByText('have been safely delivered').waitFor()
  const [name, file] = [...fake.files].find(([k]) => k.startsWith('birthday-videos'))!
  writeFileSync(join(out, `saved-video.${name.split('.').pop()}`), file.bytes)
}

/** Records a short clip and fills in the name, ready to send. */
async function recorded(kind: 'voice' | 'video', name: string) {
  const page = await open(`/${kind}`, { ...media, ...phone })
  await button(page, /^Turn on my/).click()
  await button(page, 'Start recording').click()
  await page.getByText(/0:0[2-9]/).waitFor()
  await button(page, 'Stop').click()
  await page.getByLabel('Your full name').fill(name)
  return page
}
const rows = async (table: string, name: string) =>
  (await fake.db.query<{ storage_path: string }>(`select * from ${table} where contributor_name = $1`, [name])).rows
const HOLD = () => new Promise<void>(() => {})
const PUT = '**/object/upload/sign/**'

async function lostConnection() {
  const page = await recorded('voice', 'Retry Voice')
  await page.route(PUT, HOLD)
  await button(page, 'Send my voice message').click()
  await page.getByText('Sending, 0%').waitFor()
  assert.ok(await button(page, 'Record again').isDisabled())
  await page.context().setOffline(true)
  await page.getByText('The connection was lost').waitFor()
  assert.ok(await button(page, 'Retry upload').isEnabled())
  assert.ok(await button(page, 'Record again').isEnabled())
  const [copy] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', { name: 'Save a copy' }).click()])
  assert.match(copy.suggestedFilename(), /^birthday-message\./)
  await shot(page, 'phone-retry', true)

  // Moving around the website keeps the recording.
  await page.getByRole('link', { name: 'Mrs Adetooke Abiodun Aderemi Orisi @60' }).click()
  await page.getByRole('heading', { name: 'Check your recording' }).waitFor({ state: 'detached' })
  await page.goBack()
  await page.getByText('has not been delivered yet').waitFor()
  assert.equal(await page.getByLabel('Your full name').inputValue(), 'Retry Voice')
  await page.waitForFunction(() => (document.querySelector<HTMLMediaElement>('main audio')?.readyState ?? 0) > 0)

  await page.context().setOffline(false)
  await page.unroute(PUT)
  // Several presses in the same instant.
  await page.locator('main form').evaluate((f: HTMLFormElement) => { for (let i = 0; i < 5; i++) f.requestSubmit() })
  await page.getByText('have been safely delivered').waitFor()
  assert.equal((await rows('voice_messages', 'Retry Voice')).length, 1)
  assert.equal((await rows('media_uploads', 'Retry Voice')).length, 1)
}

async function lostConfirmation() {
  const page = await recorded('video', 'Retry Video')
  // Make the page's long timeouts 15 times shorter: 45 seconds becomes 3.
  await page.evaluate(() => {
    const real = window.setTimeout.bind(window)
    window.setTimeout = ((fn: () => void, ms = 0) => real(fn, ms >= 10_000 ? ms / 15 : ms)) as typeof window.setTimeout
  })
  await page.route(PUT, HOLD)
  await button(page, 'Send my video message').click()
  await page.getByText('the upload has stalled').waitFor()
  await page.getByText('The upload stopped moving').waitFor()
  await page.unroute(PUT)

  // The website's own server stops answering.
  await page.route('**/api/media', HOLD)
  await button(page, 'Retry upload').click()
  await page.getByText('checking whether your recording already arrived').waitFor()
  await page.getByText('The upload stopped moving').waitFor()
  await page.unroute('**/api/media')

  // The recording is delivered, but the confirmation never reaches the phone.
  await page.route('**/api/media', async (route) => {
    const response = await route.fetch()
    return response.status() === 201 ? route.abort('connectionreset') : route.fulfill({ response })
  })
  await button(page, 'Retry upload').click()
  await page.getByText('The connection was lost').waitFor()
  assert.equal((await rows('video_messages', 'Retry Video')).length, 1)
  await page.unroute('**/api/media')

  let uploads = 0
  page.on('request', (r) => { if (r.method() === 'PUT') uploads++ })
  await button(page, 'Retry upload').click()
  await page.getByText('have been safely delivered').waitFor()
  assert.equal(uploads, 0, 'a delivered recording was uploaded again')
  assert.equal((await rows('video_messages', 'Retry Video')).length, 1)
  assert.equal((await rows('media_uploads', 'Retry Video')).length, 1)
}

async function denied() {
  const page = await open('/video')
  await page.evaluate(() => {
    navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('', 'NotAllowedError'))
  })
  await button(page, 'Turn on my camera').click()
  await page.getByText('is blocking the camera and microphone').waitFor()
}

async function looks() {
  const page = await open('/')
  await page.waitForTimeout(1500)
  await shot(page, 'home', true)
  await button(page, 'Play music').click()
  await button(page, 'Mute music').click()
  await button(page, 'Unmute music').waitFor()
  const position = () => page.evaluate(() => document.querySelector('audio')!.currentTime)
  await page.waitForFunction(() => document.querySelector('audio')!.currentTime > 0.5)
  await button(page, 'Pause music').click()
  await button(page, 'Play music').waitFor()
  const paused = await position()
  await button(page, 'Play music').click()
  await button(page, 'Pause music').waitFor()
  assert.ok(await position() >= paused, 'the music restarted instead of resuming')
  // A second tab takes over instead of playing on top.
  const second = await page.context().newPage()
  await second.goto(base)
  await button(second, 'Play music').click()
  await button(second, 'Pause music').waitFor()
  await button(page, 'Play music').waitFor()
  await second.close()
  await page.goto(`${base}/gallery`)
  await button(page, 'Next photograph').click()
  await page.getByText('Seed photo 2').waitFor()
  await button(page, 'View full screen').click()
  const dialog = page.getByRole('dialog')
  await dialog.getByText('2 of 2').waitFor()
  await dialog.getByRole('button', { name: 'Previous photograph' }).click()
  await dialog.getByText('1 of 2').waitFor()
  await page.keyboard.press('ArrowRight')
  await dialog.getByText('2 of 2').waitFor()
  await dialog.getByRole('button', { name: 'Play slideshow' }).click()
  await dialog.getByText('1 of 2').waitFor()
  await dialog.getByRole('button', { name: 'Close' }).click()
  await button(page, 'Open Seed photo 2').click()
  await dialog.getByText('2 of 2').waitFor()
  await page.keyboard.press('Escape')
  await dialog.waitFor({ state: 'detached' })
  await shot(page, 'gallery')
  const small = await open('/', phone)
  await small.waitForTimeout(1500)
  await shot(small, 'phone-home')
  await small.emulateMedia({ reducedMotion: 'reduce' })
  for (const [width, path] of [[360, '/'], [360, '/message'], [360, '/video'], [360, '/gallery'], [820, '/'], [820, '/message']] as const) {
    await small.setViewportSize({ width, height: 800 })
    await small.goto(base + path)
    await small.waitForTimeout(400)
    const over = await small.evaluate(() => document.documentElement.scrollWidth - innerWidth)
    assert.ok(over <= 0, `${path} at ${width}px scrolls sideways by ${over}px`)
  }
}

async function countdownEnds() {
  const context = await browser.newContext()
  const page = await context.newPage()
  await page.route('**/rpc/get_celebration_state', (r) => r.fulfill({ json: { revealed: false, server_time: new Date(Date.parse('2026-12-24T22:59:57Z')).toISOString() } }))
  await page.goto(base)
  await page.getByText('Happy 60th birthday, Ma!').waitFor({ timeout: 15_000 })
}

async function administer() {
  await fake.db.exec('delete from gallery_images')
  const visitor = await open('/tributes')
  await visitor.getByText('Something beautiful is waiting').waitFor()
  await shot(visitor, 'sealed')

  const page = await open('/admin')
  const login = async (password: string) => {
    await page.getByLabel('Email').fill(ADMINS[0].email)
    await page.getByLabel('Password').fill(password)
    await button(page, 'Sign in').click()
  }
  await login('wrong')
  await page.getByText('password is not right').waitFor()
  problems.splice(0, problems.length, ...problems.filter((p) => !p.includes('/admin: Failed to load resource')))
  await login(PASSWORD)
  await page.getByText('3 waiting for review').waitFor()
  await shot(page, 'admin')
  for (const tab of [/^Written/, /^Voice/, /^Video/]) {
    await button(page, tab).click()
    if (String(tab) !== String(/^Written/)) {
      await page.getByRole('button', { name: 'Play', exact: true }).click()
      await page.waitForFunction(() => (document.querySelector<HTMLMediaElement>('main audio, main video')?.currentTime ?? 0) > 0.3)
      const [download] = await Promise.all([page.waitForEvent('download'), button(page, 'Download').click()])
      assert.match(download.suggestedFilename(), /Tester-(voice|video)\./)
    }
    await button(page, 'Approve').click()
    await page.locator('main li').getByText('Approved', { exact: true }).waitFor()
  }
  await page.getByRole('button', { name: 'Photos', exact: true }).click()
  const png = await page.screenshot()
  await page.locator('input[type=file]').setInputFiles([{ name: 'a.png', mimeType: 'image/png', buffer: png }, { name: 'b.png', mimeType: 'image/png', buffer: png }])
  await page.locator('main li').nth(1).waitFor()
  await page.getByLabel('Caption for photograph 1').fill('First caption')
  await page.getByLabel('Caption for photograph 1').blur()
  await page.getByAltText('First caption').waitFor()
  await button(page, 'Move later').first().click()
  await page.locator('main li').nth(1).getByAltText('First caption').waitFor()
  await button(page, 'Show on the home page').first().click()
  await button(page, 'Shown on the home page').waitFor()
  await button(page, 'Delete photograph').nth(1).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click()
  await page.getByAltText('First caption').waitFor({ state: 'detached' })

  await page.getByRole('button', { name: 'Reveal', exact: true }).click()
  await page.getByLabel('Date').fill('2030-01-02')
  await page.getByLabel('Time', { exact: true }).fill('09:30')
  await button(page, 'Save schedule').click()
  await page.getByText(/2 January 2030.*09:30/).waitFor()
  await button(page, 'UNLOCK THE CELEBRATION').click()
  await button(page, 'Yes, unlock it').click()
  await page.getByText('The celebration is open.', { exact: true }).waitFor()
  await shot(page, 'admin-reveal')

  await visitor.reload()
  await visitor.getByRole('dialog').waitFor()
  await visitor.waitForTimeout(3500)
  await shot(visitor, 'reveal')
  await button(visitor, 'Open the tributes').click()
  await visitor.getByText('edited by me').waitFor()
  await visitor.waitForTimeout(500)
  await shot(visitor, 'wall')
  for (const [tab, kind] of [['Voice Messages', 'voice'], ['Video Tributes', 'video']]) {
    await button(visitor, new RegExp(tab)).click()
    await button(visitor, `Play ${kind} message`).click()
    await visitor.waitForFunction(() => (document.querySelector<HTMLMediaElement>('main audio, main video')?.currentTime ?? 0) > 0.3)
  }
  await shot(visitor, 'wall-video')

  await button(page, 'Seal it again').click()
  await button(page, 'Yes, seal it').click()
  await page.getByText('sealed again').waitFor()
  await visitor.reload()
  await visitor.getByText('Something beautiful is waiting').waitFor()
}

let failed = false
const step = async (name: string, fn: () => Promise<void>) => {
  const began = Date.now()
  try {
    await fn()
    console.log(`ok    ${name} (${((Date.now() - began) / 1000).toFixed(1)}s)`)
  } catch (error) {
    failed = true
    console.log(`FAIL  ${name}: ${(error as Error).message.slice(0, 700)}`)
  }
}
// Two groups, because recording needs a fair share of the processor.
await Promise.all([
  step('written message with helper, edit and preview', written),
  step('video: watermark, time limit, playback, send', video),
  step('blocked camera explains what to do', denied),
])
await Promise.all([
  step('voice: pause, continue, re-record, delete, send', voice),
  step('home, music, gallery and screen sizes', looks),
  step('countdown reaches zero', countdownEnds),
])
// These break the network on purpose, so their failed requests are expected.
const before = problems.length
await Promise.all([
  step('lost connection: controls return, copy, keep, retry once', lostConnection),
  step('stalled upload, silent server, lost confirmation: no duplicate', lostConfirmation),
])
problems.push(...problems.splice(before).filter((p) => !p.includes('Failed to load resource')))
for (const t of ['voice_messages', 'video_messages']) await fake.db.exec(`delete from ${t} where contributor_name like 'Retry %'`)
if (!failed) await step('admin review, photos, schedule, reveal, reverse', administer)
if (problems.length) { failed = true; console.log('Browser errors:\n' + [...new Set(problems)].join('\n').slice(0, 3000)) }
await Promise.all([browser.close(), site.close(), fake.close()])
groq.close()
process.exit(failed ? 1 : 0)
