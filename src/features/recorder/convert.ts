// Loaded only when a guest chooses a file, because the media library is large.
import {
  BlobSource, BufferTarget, canEncodeAudio, canEncodeVideo, Conversion, Input, MP4, Mp4OutputFormat, Output, QTFF, WEBM, WebMOutputFormat,
  type InputAudioTrack,
} from 'mediabunny'
import { MEDIA } from '../../../api/_lib/contract'
import type { Clip } from '../../lib/drafts'
import { drawWatermark, loadWatermarkFont } from './watermark'

const { maxSeconds, maxBytes } = MEDIA.video
/** For the file a guest chooses. It is read in pieces, and only the much smaller result is sent, within maxBytes. */
const MAX_ORIGINAL = 200 * 1024 * 1024
/** Phones often save a 90-second video as 90.1 seconds. */
const GRACE = 0.5
const MIMES = ['video/mp4', 'video/quicktime', 'video/webm', 'video/x-m4v', 'video/3gpp', 'application/octet-stream', '']
// The same picture size and quality as videos recorded here.
const LONG_SIDE = 960
const VIDEO_BITS = 1_150_000
const AUDIO_BITS = 96_000

/** A problem to show the guest as it is. */
export class VideoFileError extends Error {}

const wrongType = () => new VideoFileError('That file is not a video we can use. Please choose an MP4, MOV or WebM video.')
const unreadable = () => new VideoFileError(
  'This browser could not open that video. It may be damaged, or saved in a format this browser cannot play. Please choose an MP4 video, or record a new one here.')

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.ceil(s) % 60).padStart(2, '0')}`

/** Picks a format this browser can write, keeping the original sound untouched whenever the format allows it. */
async function chooseFormat(audio: InputAudioTrack | null, size: { width: number; height: number }) {
  const sound = await audio?.getCodec()
  const canWrite = async (codec: 'aac' | 'opus') => !audio || sound === codec || (await audio.canDecode() && await canEncodeAudio(codec))
  // MP4 first: it plays everywhere, including older iPhones.
  if (await canEncodeVideo('avc', size) && await canWrite('aac')) return { format: new Mp4OutputFormat(), mime: 'video/mp4', video: 'avc', audio: 'aac' } as const
  for (const video of ['vp9', 'vp8'] as const) {
    if (await canEncodeVideo(video, size) && await canWrite('opus')) return { format: new WebMOutputFormat(), mime: 'video/webm', video, audio: 'opus' } as const
  }
  throw new VideoFileError('This browser cannot prepare that video. Please try an up-to-date Chrome or Safari, or record a new video here.')
}

const read = (blob: Blob) => new Input({ source: new BlobSource(blob), formats: [MP4, QTFF, WEBM] })

/**
 * Checks a chosen file, then writes a new video with the watermark drawn into every frame.
 * Each frame keeps its original time, so a slow phone takes longer but never loses pictures or sync.
 * The frames are drawn on the given canvas, which also serves as the preview.
 */
export async function addWatermark(file: File, canvas: HTMLCanvasElement, signal: AbortSignal, onProgress: (percent: number) => void): Promise<Clip> {
  if (!file.size) throw new VideoFileError('That file is empty. Please choose another video.')
  if (!MIMES.includes(file.type.split(';')[0].toLowerCase())) throw wrongType()
  if (file.size > MAX_ORIGINAL) {
    throw new VideoFileError(`That video is ${Math.ceil(file.size / 1024 / 1024)} MB, and the limit is ${MAX_ORIGINAL / 1024 / 1024} MB. ` +
      'Try a shorter video. You can also send it to yourself on WhatsApp, save that smaller copy, and choose it here.')
  }
  const input = read(file)
  let made: Input | undefined
  try {
    // Looks inside the file, because its name and declared type can both be wrong.
    if (!await input.canRead()) throw wrongType()
    const video = await input.getPrimaryVideoTrack()
    if (!video) throw wrongType()
    const audio = await input.getPrimaryAudioTrack()
    const duration = await input.computeDuration()
    if (duration > maxSeconds + GRACE) {
      throw new VideoFileError(`That video is ${clock(duration)} long. Please choose one that is ${maxSeconds} seconds or shorter, or trim it first.`)
    }
    if (duration < 1) throw new VideoFileError('That video is too short. Please choose one that is at least a second long.')
    // A file that was cut off while downloading still states its full length.
    if ((await input.getDurationFromMetadata() ?? 0) > duration + 1.5) throw unreadable()
    if (!await video.canDecode()) throw unreadable()

    const shownWidth = await video.getDisplayWidth(), shownHeight = await video.getDisplayHeight()
    const scale = Math.min(1, LONG_SIDE / Math.max(shownWidth, shownHeight))
    const width = Math.max(2, Math.round((shownWidth * scale) / 2) * 2), height = Math.max(2, Math.round((shownHeight * scale) / 2) * 2)
    const { averagePacketRate } = await video.computePacketStats(120)
    const target = await chooseFormat(audio, { width, height })
    await loadWatermarkFont()
    signal.throwIfAborted()
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d', { alpha: false })!

    const output = new Output({ format: target.format, target: new BufferTarget() })
    const conversion = await Conversion.init({
      input, output, tracks: 'primary', showWarnings: false,
      // Location and device details stay on the guest's phone.
      tags: {},
      video: {
        codec: target.video, bitrate: VIDEO_BITS, forceTranscode: true, allowTransformationMetadata: false, keyFrameInterval: 2,
        width, height, fit: 'contain', ...(averagePacketRate > 33 && { frameRate: 30 }),
        process: (frame) => {
          frame.draw(ctx, 0, 0, width, height)
          drawWatermark(ctx, width, height)
          return canvas
        },
      },
      audio: { codec: target.audio, bitrate: AUDIO_BITS },
    })
    // Never deliver a video that has quietly lost its sound or picture.
    if (!conversion.isValid || conversion.utilizedTracks.length !== (audio ? 2 : 1)) throw unreadable()
    conversion.onProgress = (part) => onProgress(Math.min(99, Math.floor(part * 100)))
    const cancel = () => void conversion.cancel()
    signal.addEventListener('abort', cancel)
    try {
      signal.throwIfAborted()
      await conversion.execute()
    } finally {
      signal.removeEventListener('abort', cancel)
    }
    signal.throwIfAborted()

    const blob = new Blob([output.target.buffer!], { type: target.mime })
    if (blob.size > maxBytes) throw new VideoFileError('That video is too large once prepared. Please choose a shorter one.')
    // Open the result, to be sure it is whole. A damaged original gives a short one.
    made = read(blob)
    const picture = await made.getPrimaryVideoTrack(), sound = await made.getPrimaryAudioTrack()
    const expected = await video.computeDuration() - Math.max(0, await video.getFirstTimestamp())
    if (!picture || !!audio !== !!sound || await picture.computeDuration() < expected - 1) throw unreadable()
    return { blob, url: URL.createObjectURL(blob), mime: target.mime, duration: Math.min(duration, maxSeconds), source: 'file' }
  } catch (error) {
    if (signal.aborted || error instanceof VideoFileError) throw error
    // Damaged files make the decoder fail in many different ways.
    console.warn(error)
    throw unreadable()
  } finally {
    input.dispose()
    made?.dispose()
  }
}
