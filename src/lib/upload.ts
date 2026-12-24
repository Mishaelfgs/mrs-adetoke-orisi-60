import type { MediaKind } from '../../api/_lib/contract'
import type { Draft } from './drafts'

const SECOND = 1000
/** Longer than the server's own 30-second limit. */
const API_TIMEOUT = 35 * SECOND
/** No bytes moving for this long: tell the guest, but keep trying. */
const SLOW_AFTER = 10 * SECOND
/** No bytes moving for this long: give up, so the guest can retry. */
const STALLED_AFTER = 45 * SECOND
/** Everything is sent and storage has not answered. Slow phones may still be emptying their buffers. */
const ANSWER_WITHIN = 120 * SECOND
/** Steady but very slow connections may take a while. This is the limit for the whole file. */
const UPLOAD_TIMEOUT = 20 * 60 * SECOND

export type Stage = 'checking' | 'preparing' | 'uploading' | 'confirming'
export interface Progress { stage: Stage; percent: number; slow: boolean }

export class UploadError extends Error {
  reason: 'offline' | 'stalled' | 'failed'
  constructor(reason: UploadError['reason'], message = 'The upload did not finish.') {
    super(message)
    this.reason = reason
  }
}

interface Reply { status: number; data: { ok?: boolean; error?: string; uploadId?: string; uploadUrl?: string } | null }

async function call(body: unknown, signal: AbortSignal): Promise<Reply> {
  const controller = new AbortController()
  const abort = () => controller.abort()
  let late = false
  const timer = setTimeout(() => { late = true; abort() }, API_TIMEOUT)
  signal.addEventListener('abort', abort)
  if (signal.aborted) abort()
  try {
    const response = await fetch('/api/media', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: controller.signal,
    })
    const text = await response.text()
    let data: Reply['data'] = null
    try { data = JSON.parse(text) } catch { /* Not our server, for example a Wi-Fi sign-in page. */ }
    return { status: response.status, data }
  } catch {
    throw new UploadError(late ? 'stalled' : 'offline')
  } finally {
    clearTimeout(timer)
    signal.removeEventListener('abort', abort)
  }
}

/** Sends the file. Resolves false if storage answered but refused it. XHR, because only XHR reports progress. */
function transfer(url: string, file: Blob, signal: AbortSignal, onProgress: (p: Progress) => void) {
  return new Promise<boolean>((resolve, reject) => {
    const form = new FormData()
    form.append('cacheControl', '3600')
    form.append('', file)
    const xhr = new XMLHttpRequest()
    let percent = 0
    let sent = 0
    let slow: ReturnType<typeof setTimeout>
    let stalled: ReturnType<typeof setTimeout>

    const settle = (finish: () => void) => {
      clearTimeout(slow)
      clearTimeout(stalled)
      clearTimeout(limit)
      window.removeEventListener('offline', offline)
      signal.removeEventListener('abort', offline)
      finish()
    }
    const giveUp = (reason: UploadError['reason']) => settle(() => {
      reject(new UploadError(reason))
      xhr.abort()
    })
    const offline = () => giveUp('offline')
    const watch = (stage: Stage, patience: number) => {
      clearTimeout(slow)
      clearTimeout(stalled)
      slow = setTimeout(() => onProgress({ stage, percent, slow: true }), SLOW_AFTER)
      stalled = setTimeout(() => giveUp('stalled'), patience)
      onProgress({ stage, percent, slow: false })
    }
    const limit = setTimeout(() => giveUp('stalled'), UPLOAD_TIMEOUT)

    xhr.open('PUT', url)
    xhr.upload.onprogress = (e) => {
      if (e.loaded <= sent) return
      sent = e.loaded
      if (e.lengthComputable) percent = Math.round((e.loaded / e.total) * 100)
      watch('uploading', STALLED_AFTER)
    }
    xhr.upload.onload = () => { percent = 100; watch('confirming', ANSWER_WITHIN) }
    xhr.onload = () => settle(() => resolve(xhr.status >= 200 && xhr.status < 300))
    xhr.onerror = offline
    window.addEventListener('offline', offline)
    signal.addEventListener('abort', offline)
    watch('uploading', STALLED_AFTER)
    if (signal.aborted) return offline()
    xhr.send(form)
  })
}

/**
 * Delivers a recording. Safe to call again after any failure: it reuses the same
 * upload record, asks the server whether the recording already arrived, and only
 * sends the file again if it did not.
 */
export async function sendRecording(kind: MediaKind, draft: Draft, signal: AbortSignal, onProgress: (p: Progress) => void) {
  const { clip: { blob, mime, duration, source }, person } = draft
  const tell = (stage: Stage, percent = 0) => onProgress({ stage, percent, slow: false })

  /** True when delivered. Otherwise a fresh link to the same path, or nothing if the record has expired. */
  const finish = async (): Promise<true | string | undefined> => {
    const { status, data } = await call({ action: 'complete', uploadId: draft.uploadId }, signal)
    if (status < 300 && data?.ok) return true
    if (status === 409 && data?.uploadUrl) return data.uploadUrl
    if (status === 404 || status === 410) {
      // The server can never complete this record now, so starting a new one cannot make a duplicate.
      if (data?.error) return void (draft.uploadId = undefined)
    }
    throw new UploadError('failed', data?.error)
  }

  let url: string | undefined
  if (draft.uploadId) {
    tell('checking')
    const result = await finish()
    if (result === true) return
    url = result
  }
  if (!url) {
    tell('preparing')
    const { status, data } = await call({ action: 'start', kind, ...person, mime, duration, size: blob.size, source }, signal)
    if (status >= 300 || !data?.uploadId || !data.uploadUrl) throw new UploadError('failed', data?.error)
    draft.uploadId = data.uploadId
    url = data.uploadUrl
  }
  await transfer(url, blob, signal, onProgress)
  // Ask even if storage refused the file: an earlier attempt may have arrived after we stopped waiting.
  tell('confirming', 100)
  if (await finish() !== true) throw new UploadError('failed')
}
