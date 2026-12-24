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
