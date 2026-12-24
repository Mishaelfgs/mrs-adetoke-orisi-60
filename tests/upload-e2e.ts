// Uploads real video files through the page, then inspects what was delivered. Needs ffmpeg.
//   npm run test:upload [folder] [chrome|firefox]
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { chromium, firefox, type Page } from 'playwright-core'
import { ADMINS, PASSWORD, SECRET, startFake } from './fake-supabase.ts'
import { serveBuild } from './serve-build.ts'

const out = process.argv[2] ?? 'test-results'
const engine = process.argv[3] ?? 'chrome'
const [dbPort, sitePort] = engine === 'chrome' ? [54989, 5189] : [54979, 5179]
mkdirSync(out, { recursive: true })
const at = (name: string) => join(out, name)
const ff = (...args: string[]) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args], { maxBuffer: 5e8 })

// A blue picture that turns white, and a beep that sounds, for the first tenth of every second.
const picture = (size: string, s: number, rate = 30) => ['-f', 'lavfi', '-i', `color=0x2040a0:s=${size}:r=${rate}:d=${s},drawbox=c=white:t=fill:enable='lt(mod(t,1),0.1)'`]
const sound = (s: number) => ['-f', 'lavfi', '-i', `aevalsrc='if(lt(mod(t,1),0.1),0.6*sin(2*PI*1000*t),0)':s=48000:d=${s}`]
const h264 = ['-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-movflags', '+faststart']
ff(...picture('1280x720', 6), ...sound(6), ...h264, at('in.mp4'))
ff(...picture('1920x1080', 4, 60), ...sound(4), ...h264, at('flat.mov'))
// The format iPhones use to save space. Not every browser can open it.
ff(...picture('1280x720', 3), ...sound(3), '-c:v', 'libx265', '-preset', 'ultrafast', '-x265-params', 'log-level=none', '-tag:v', 'hvc1', '-pix_fmt', 'yuv420p', '-c:a', 'aac', at('hevc.mov'))
// Phones store upright video sideways, with a note to turn it.
ff('-display_rotation', '90', '-i', at('flat.mov'), '-c', 'copy', at('in.mov'))
ff(...picture('640x480', 4), ...sound(4), '-c:v', 'libvpx', '-b:v', '1M', '-deadline', 'realtime', '-c:a', 'libopus', '-f', 'webm', '-live', '1', at('in.webm'))
ff(...picture('640x360', 3), ...h264, at('nosound.mp4'))
ff(...picture('320x180', 95), ...sound(95), ...h264, at('long.mp4'))
ff(...picture('320x180', 90.1), ...sound(90.1), ...h264, at('ninety.mp4'))
ff('-i', at('in.webm'), '-c', 'copy', at('in.mkv'))
// A full-length phone recording, far larger than storage accepts.
ff(...picture('1920x1080', 90, 30).map((a) => a.replace(/^color.*/, '$&,noise=alls=24:allf=t')), ...sound(90), ...h264, '-b:v', '16M', '-minrate', '16M', '-maxrate', '16M', '-bufsize', '8M', at('phone.mp4'))
assert.ok(statSync(at('phone.mp4')).size > 100 * 1024 * 1024, 'the large test video is too small')
const good = readFileSync(at('in.mp4'))
writeFileSync(at('big.mp4'), Buffer.concat([good, Buffer.alloc(201 * 1024 * 1024)]))
writeFileSync(at('text.mp4'), 'this is not a video at all')
writeFileSync(at('damaged.mp4'), Buffer.concat([good.subarray(0, 40), Buffer.alloc(50_000, 7)]))
writeFileSync(at('cut.mp4'), good.subarray(0, Math.round(good.length / 2)))

Object.assign(process.env, {
  VITE_SUPABASE_URL: `http://localhost:${dbPort}`, VITE_SUPABASE_PUBLISHABLE_KEY: 'test-publishable', SUPABASE_SECRET_KEY: SECRET, RATE_LIMIT_SALT: 'test',
})
const [fake, site, browser] = await Promise.all([
  startFake(dbPort),
  serveBuild(sitePort, at(`dist-${engine}`), `http://localhost:${dbPort}`),
  engine === 'chrome' ? chromium.launch({ channel: 'chrome' }) : firefox.launch(),
])
const problems: string[] = []
const open = async (path = '/video', small = true) => {
  const context = await browser.newContext(small
    ? { viewport: { width: 390, height: 844 }, hasTouch: true, ...(engine === 'chrome' && { isMobile: true, deviceScaleFactor: 2 }) } : { viewport: { width: 1200, height: 900 } })
  context.setDefaultTimeout(20_000)
  const page = await context.newPage()
  page.on('pageerror', (e) => problems.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()) })
  await page.goto(`http://localhost:${sitePort}${path}`)
  return page
}
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name })
const choose = async (page: Page, file: string) => {
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), button(page, 'Choose a video').click()])
  await chooser.setFiles(at(file))
}
const prepare = async (page: Page, file: string) => {
  await choose(page, file)
}
const review = (page: Page, timeout = 20_000) => page.getByRole('heading', { name: 'Check your video' }).waitFor({ timeout })
const rows = async (table: string, name: string) =>
  (await fake.db.query<{ storage_path: string; mime_type: string; status: string; duration_seconds: number }>(`select * from ${table} where contributor_name = $1`, [name])).rows

/** Times when a signal goes from quiet to loud. */
const rises = (levels: number[], step: number, limit: number) => levels.flatMap((v, i) => (v > limit && (levels[i - 1] ?? 0) <= limit ? [i * step] : []))

function inspect(name: string, seconds: number, shape: 'wide' | 'tall', hasSound = true) {
  const probe = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-of', 'json', at(name)]).toString())
  const v = probe.streams.find((s: { codec_type: string }) => s.codec_type === 'video')
  assert.equal(probe.streams.some((s: { codec_type: string }) => s.codec_type === 'audio'), hasSound, 'audio track')
  assert.equal(v.height > v.width ? 'tall' : 'wide', shape)

  // The watermark area holds dark plum and gold in every single frame. The source never does.
  const W = 240, H = shape === 'tall' ? 426 : 136
  const raw = ff('-i', at(name), '-vf', `fps=30,scale=${W}:${H}`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-')
  const frames = raw.length / (W * H * 3)
  assert.ok(Math.abs(frames / 30 - seconds) < 0.7, `lasts ${frames / 30}s, not ${seconds}s`)
  let least = Infinity
  const light: number[] = []
  for (let f = 0; f < frames; f++) {
    let gold = 0
    for (let y = Math.floor(H * 0.8); y < H; y++) for (let x = 0; x < W; x++) {
      const i = (f * H * W + y * W + x) * 3
      if (raw[i] > 130 && raw[i] - raw[i + 2] > 25 && raw[i + 1] > 95) gold++
    }
    least = Math.min(least, gold)
    light.push(raw[(f * H * W + Math.floor(H * 0.3) * W + W / 2) * 3])
  }
  assert.ok(least > 60, `a frame has no watermark (${least} gold pixels)`)

  let offset = 0
  if (hasSound) {
    const pcm = ff('-i', at(name), '-vn', '-ac', '1', '-ar', '8000', '-f', 's16le', '-')
    const samples = new Int16Array(pcm.buffer.slice(pcm.byteOffset, pcm.byteOffset + pcm.length - pcm.length % 2))
    const loud: number[] = []
    for (let i = 0; i + 80 <= samples.length; i += 80) loud.push(Math.max(...samples.subarray(i, i + 80)))
    const beeps = rises(loud, 0.01, 4000), flashes = rises(light, 1 / 30, 150)
    assert.ok(beeps.length >= seconds - 1, `only ${beeps.length} beeps`)
    const gaps = beeps.slice(1).map((b) => b - flashes.reduce((a, f) => (Math.abs(f - b) < Math.abs(a - b) ? f : a), 99)).sort((a, b) => a - b)
    offset = gaps[Math.floor(gaps.length / 2)]
    assert.ok(Math.abs(offset) < 0.08, `sound is ${offset.toFixed(2)}s away from the picture`)
  }
  ff('-ss', String(seconds / 2), '-i', at(name), '-frames:v', '1', at(`${name}.png`))
  return `${v.codec_name} ${v.width}x${v.height}, ${frames} frames, fewest gold pixels ${least}${hasSound ? `, sound offset ${Math.round(offset * 1000)}ms` : ''}`
}
const save = (path: string, name: string) => {
  const file = `${engine}-${name}.${path.split('.').pop()}`
  writeFileSync(at(file), fake.files.get(`birthday-videos/${path}`)!.bytes)
  return file
}

async function deliver(file: string, name: string, seconds: number, shape: 'wide' | 'tall', hasSound = true) {
  const page = await open()
  if (file === 'in.mp4') await page.screenshot({ path: at(`${engine}-choices.png`), fullPage: true })
  await prepare(page, file)
  if (file === 'in.mov') { await page.getByText('Adding the birthday watermark').waitFor(); await page.screenshot({ path: at(`${engine}-working.png`) }) }
  await review(page)
  // The preview is the prepared copy, and it plays.
  const player = page.locator('video[controls]')
  await player.evaluate((v: HTMLVideoElement) => v.play())
  await page.waitForFunction(() => document.querySelector<HTMLVideoElement>('video[controls]')!.currentTime > 0.5)
  if (file === 'in.mov') await page.screenshot({ path: at(`${engine}-review.png`), fullPage: true })
  await page.getByLabel('Your full name').fill(name)
  // Several presses in the same instant make one tribute.
  await page.locator('main form').evaluate((f: HTMLFormElement) => { for (let i = 0; i < 4; i++) f.requestSubmit() })
  await page.getByText('have been safely delivered').waitFor().catch(async () => {
    const uploads = await rows('media_uploads', name)
    throw new Error(`not delivered. Uploads: ${JSON.stringify(uploads)}. Page: ${(await page.locator('main form').innerText()).slice(-400)}`)
  })
  const [row, ...extra] = await rows('video_messages', name)
  assert.equal(extra.length, 0)
  assert.equal(row.status, 'pending')
  assert.match(row.storage_path, /^file-/)
  assert.equal(row.duration_seconds, seconds)
  return inspect(save(row.storage_path, name.replaceAll(' ', '-')), seconds, shape, hasSound)
}

async function hevc() {
  const page = await open()
  await choose(page, 'hevc.mov')
  await page.getByRole('heading', { name: 'Check your video' }).or(page.getByText('could not open that video')).waitFor()
  if (!await page.getByRole('heading', { name: 'Check your video' }).count()) return 'not supported here, refused clearly'
  await page.context().close()
  return deliver('hevc.mov', 'Hevc Upload', 3, 'wide')
}

async function refusals() {
  const page = await open()
  const refused = async (file: string, message: string | RegExp) => {
    await choose(page, file)
    await page.getByRole('alert').getByText(message).waitFor().catch(async () => { throw new Error(`${file}: page says ${(await page.locator('main').innerText()).slice(0, 300)}`) })
    assert.ok(await button(page, 'Choose a video').isVisible() && await button(page, 'Turn on my camera').isVisible())
    assert.equal(await page.locator('main form').count(), 0)
  }
  await refused('long.mp4', /1:3\d long/)
  await refused('big.mp4', 'the limit is 200 MB')
  await refused('text.mp4', 'not a video we can use')
  await refused('in.mkv', 'not a video we can use')
  await refused('damaged.mp4', 'could not open that video')
  // Starts well, then breaks off.
  await refused('cut.mp4', 'could not open that video')
  // Cancel part-way, then choose again. A video of 90.1 seconds counts as 90.
  await choose(page, 'ninety.mp4')
  await page.getByText('Adding the birthday watermark').waitFor()
  await button(page, 'Cancel').click()
  await button(page, 'Choose a video').waitFor()
  await page.waitForTimeout(1000)
  assert.equal(await page.locator('main form').count(), 0)

  // A browser without the needed features says so, and sends nothing.
  const old = await open()
  await old.evaluate(() => { Reflect.deleteProperty(window, 'VideoEncoder') })
  await button(old, 'Choose a video').click()
  await old.getByText('cannot add the birthday watermark').waitFor()
}

async function lostConnection() {
  const page = await open()
  await prepare(page, 'in.mp4')
  await review(page)
  await page.getByLabel('Your full name').fill('Retried Upload')
  // The connection drops during sending. The prepared video is kept and can be sent again.
  const PUT = '**/object/upload/sign/**'
  await page.route(PUT, () => new Promise<void>(() => {}))
  await button(page, 'Send my video message').click()
  await page.getByText('Sending, 0%').waitFor()
  await page.context().setOffline(true)
  await page.getByText('The connection was lost').waitFor()
  await page.context().setOffline(false)
  await page.unroute(PUT)
  await button(page, 'Retry upload').click()
  await page.getByText('have been safely delivered').waitFor()
  const saved = await rows('video_messages', 'Retried Upload')
  assert.equal(saved.length, 1)
  assert.equal((await rows('media_uploads', 'Retried Upload')).length, 1)
  problems.splice(0, problems.length, ...problems.filter((p) => !p.includes('Failed to load resource')))
  return inspect(save(saved[0].storage_path, 'Retried-Upload'), 6, 'wide')
}

async function whole() {
  const page = await open()
  await prepare(page, 'phone.mp4')
  await review(page, 200_000)
  await page.getByLabel('Your full name').fill('Whole Upload')
  await button(page, 'Send my video message').click()
  await page.getByText('have been safely delivered').waitFor()
  const [row] = await rows('video_messages', 'Whole Upload')
  assert.equal(row.duration_seconds, 90)
  return `from ${Math.round(statSync(at('phone.mp4')).size / 1048576)} MB: ${inspect(save(row.storage_path, 'Whole-Upload'), 90, 'wide')}, ${(fake.files.get(`birthday-videos/${row.storage_path}`)!.bytes.length / 1048576).toFixed(1)} MB`
}

async function moderation() {
  await fake.db.exec(`delete from video_messages where contributor_name <> 'Mp4 Upload'`)
  await fake.db.exec(`insert into video_messages (contributor_name, storage_path, mime_type, size_bytes, duration_seconds) values ('Camera Person', 'plain.mp4', 'video/mp4', 9, 5)`)
  const [{ id }] = await rows('video_messages', 'Mp4 Upload') as unknown as { id: string }[]
  const ask = () => fetch(`http://localhost:${sitePort}/api/media?kind=video&id=${id}`)
  const page = await open('/admin', false)
  await page.getByLabel('Email').fill(ADMINS[0].email)
  await page.getByLabel('Password').fill(PASSWORD)
  await button(page, 'Sign in').click()
  await button(page, /^Video/).click()
  const card = (name: string) => page.locator('main li').filter({ hasText: name })
  await card('Camera Person').getByText('recorded here').waitFor()
  await card('Mp4 Upload').getByText('uploaded from a file').waitFor()
  await card('Mp4 Upload').getByRole('button', { name: 'Play' }).click()
  await page.waitForFunction(() => (document.querySelector<HTMLVideoElement>('main video')?.currentTime ?? 0) > 0.3)
  await page.screenshot({ path: at(`${engine}-admin.png`) })
  await card('Mp4 Upload').getByRole('button', { name: 'Reject' }).click()
  await card('Mp4 Upload').getByText('Rejected').waitFor()
  await card('Mp4 Upload').getByRole('button', { name: 'Approve' }).click()
  await card('Mp4 Upload').getByText('Approved').waitFor()
  const [download] = await Promise.all([page.waitForEvent('download'), card('Mp4 Upload').getByRole('button', { name: 'Download' }).click()])
  assert.match(download.suggestedFilename(), /^Mp4-Upload-video\./)
  assert.equal((await ask()).status, 404, 'visible before the reveal')
  await fake.db.exec('update celebration_settings set is_revealed = true')
  assert.equal((await ask()).status, 200)
  await fake.db.exec('update celebration_settings set is_revealed = false')
  await card('Mp4 Upload').getByRole('button', { name: 'Delete' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Delete for good' }).click()
  await card('Mp4 Upload').waitFor({ state: 'detached' })
  assert.equal((await rows('video_messages', 'Mp4 Upload')).length, 0)
}

let failed = false
const step = async (name: string, fn: () => Promise<string | void>) => {
  const began = Date.now()
  try {
    const note = await fn()
    console.log(`ok    ${name} (${((Date.now() - began) / 1000).toFixed(1)}s)${note ? `: ${note}` : ''}`)
  } catch (error) {
    failed = true
    console.log(`FAIL  ${name}: ${(error as Error).message.slice(0, 700)}`)
  }
}
await step('MP4', () => deliver('in.mp4', 'Mp4 Upload', 6, 'wide'))
await step('MOV, upright 60 fps phone video', () => deliver('in.mov', 'Mov Upload', 4, 'tall'))
await step('WebM without a stated length', () => deliver('in.webm', 'Webm Upload', 4, 'wide'))
await step('iPhone HEVC', hevc)
await step('video without sound', () => deliver('nosound.mp4', 'Silent Upload', 3, 'wide', false))
await step('too long, too big, wrong, damaged, cancelled, old browser', refusals)
await step('lost connection, retry, one delivery', lostConnection)
await step('large 90-second phone video', whole)
await step('dashboard: label, play, reject, approve, download, delete, sealed', moderation)
if (problems.length) { failed = true; console.log('Browser errors:\n' + [...new Set(problems)].join('\n').slice(0, 3000)) }
await Promise.all([browser.close(), site.close(), fake.close()])
process.exit(failed ? 1 : 0)
