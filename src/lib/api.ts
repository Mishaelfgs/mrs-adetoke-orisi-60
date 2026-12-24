import type { MediaKind } from '../../api/_lib/contract'

const OFFLINE = 'We could not connect. Please check your internet and try again.'

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  let response: Response
  try {
    response = await fetch(url, init)
  } catch {
    throw new Error(OFFLINE)
  }
  const data = await response.json().catch(() => null)
  if (!response.ok) throw new Error(data?.error ?? 'Something went wrong. Please try again.')
  return data as T
}

export const post = <T>(url: string, body: unknown) =>
  request<T>(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })

export const tributeUrl = async (kind: MediaKind, id: string) =>
  (await request<{ url: string }>(`/api/media?kind=${kind}&id=${id}`)).url

/** XHR rather than fetch, because only XHR reports upload progress. */
function upload(url: string, file: Blob, onProgress: (percent: number) => void) {
  return new Promise<void>((resolve, reject) => {
    const form = new FormData()
    form.append('cacheControl', '3600')
    form.append('', file)
    const xhr = new XMLHttpRequest()
    xhr.open('PUT', url)
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 100))
    xhr.onload = () => (xhr.status < 300 ? resolve() : reject(new Error('The upload did not finish. Please try again.')))
    xhr.onerror = () => reject(new Error(OFFLINE))
    xhr.send(form)
  })
}

export async function sendRecording(
  input: { kind: MediaKind; name: string; relationship: string; website: string; blob: Blob; mime: string; duration: number },
  onProgress: (percent: number) => void,
) {
  const { blob, ...details } = input
  const ticket = await post<{ uploadId: string; uploadUrl: string }>('/api/media', {
    action: 'start', ...details, size: blob.size,
  })
  await upload(ticket.uploadUrl, blob, onProgress)
  await post('/api/media', { action: 'complete', uploadId: ticket.uploadId })
}
