// Synthesises the background music: "Amazing Grace" (public domain melody) on a
// soft electric piano over a warm pad. Usage: node scripts/make-music.mjs (needs ffmpeg)
import { execFileSync } from 'node:child_process'
import { rmSync, writeFileSync } from 'node:fs'

const RATE = 32000, BEAT = 60 / 66
// [MIDI note, beats]; 3/4 time in G, starting on a pickup beat.
const melody = [[62, 1], [67, 2], [71, 0.5], [67, 0.5], [71, 2], [69, 1], [67, 2], [64, 1], [62, 2], [62, 1],
  [67, 2], [71, 0.5], [67, 0.5], [71, 2], [69, 1], [74, 5], [71, 1],
  [74, 2], [71, 0.5], [67, 0.5], [71, 2], [69, 1], [67, 2], [64, 1], [62, 2], [62, 1],
  [67, 2], [71, 0.5], [67, 0.5], [71, 2], [69, 1], [67, 5]]
const G = [43, 55, 59, 62], C = [48, 55, 60, 64], D = [50, 57, 62, 66], Em = [52, 55, 59, 64]
const chords = [G, G, C, G, G, Em, D, D, G, G, C, G, Em, D, G, G]
const verse = 48, passes = 2, tail = 3
const total = Math.ceil((verse * passes * BEAT + tail) * RATE)
const out = new Float32Array(total)
const hz = (n) => 440 * 2 ** ((n - 69) / 12)

function key(note, at, beats, gain) {
  const f = hz(note), from = Math.floor(at * RATE), n = Math.min(total - from, Math.floor((beats * BEAT + 1.8) * RATE))
  for (let i = 0; i < n; i++) {
    const t = i / RATE, held = t - beats * BEAT
    const env = Math.min(1, t / 0.012) * Math.exp(-t * 0.9) * (held > 0 ? Math.exp(-held * 3) : 1)
    const bell = Math.sin(2 * Math.PI * f * 2 * t) * Math.exp(-t * 3) * 0.9
    out[from + i] += gain * env * Math.sin(2 * Math.PI * f * t + bell)
  }
}
function pad(note, at, seconds, gain) {
  const from = Math.floor(at * RATE), n = Math.min(total - from, Math.floor((seconds + 1.2) * RATE))
  for (let i = 0; i < n; i++) {
    const t = i / RATE
    const env = Math.min(1, t / 1.1) * Math.min(1, Math.max(0, (seconds + 1.2 - t) / 1.2))
    const f = hz(note) * 2 * Math.PI * t
    out[from + i] += gain * env * (Math.sin(f * 0.9985) + Math.sin(f * 1.0015) + 0.25 * Math.sin(2 * f))
  }
}
for (let p = 0; p < passes; p++) {
  const start = p * verse * BEAT
  let beat = 0
  for (const [note, beats] of melody) {
    key(note + (p ? 12 : 0), start + beat * BEAT, beats, p ? 0.17 : 0.24)
    if (p) key(note, start + beat * BEAT, beats, 0.13)
    beat += beats
  }
  chords.forEach((chord, bar) => {
    const at = start + (1 + bar * 3) * BEAT
    if (bar === 15) return
    chord.forEach((n) => pad(n, at, 3 * BEAT, 0.028))
    ;[chord[0], chord[2], chord[3]].forEach((n, i) => key(n, at + i * BEAT, 1.5, i ? 0.05 : 0.1))
  })
}
const pcm = Buffer.alloc(total * 2)
let peak = 0
for (const v of out) peak = Math.max(peak, Math.abs(v))
out.forEach((v, i) => pcm.writeInt16LE(Math.round((v / peak) * 29000), i * 2))
writeFileSync('music.pcm', pcm)
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 's16le', '-ar', String(RATE), '-ac', '1', '-i', 'music.pcm',
  '-af', `aecho=0.8:0.6:90|170|290:0.28|0.2|0.13,lowpass=f=6500,afade=t=in:d=1,afade=t=out:st=${total / RATE - 3}:d=3,loudnorm=I=-20`,
  '-ar', '44100', '-b:a', '112k', 'public/audio/instrumental.mp3'])
rmSync('music.pcm')
