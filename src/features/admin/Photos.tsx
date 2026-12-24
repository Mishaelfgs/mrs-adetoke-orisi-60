import { ArrowDown, ArrowUp, ImagePlus, Star, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Confirm, Notice, Spinner } from '../../components/ui'
import { photoUrl, supabase } from '../../lib/supabase'
import type { AdminPhoto } from './useAdminData'

/** Resizes on the device: faster to load for guests, and removes location data. */
async function shrink(file: File): Promise<Blob> {
  const image = await createImageBitmap(file, { imageOrientation: 'from-image' })
  const scale = Math.min(1, 2000 / Math.max(image.width, image.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(image.width * scale)
  canvas.height = Math.round(image.height * scale)
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
  image.close()
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not convert'))), 'image/jpeg', 0.86))
}

export function Photos({ photos, reload }: { photos: AdminPhoto[]; reload: () => Promise<void> }) {
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [removing, setRemoving] = useState<AdminPhoto | null>(null)
  const db = supabase!

  const run = async (label: string, work: () => Promise<void>) => {
    setBusy(label)
    setError('')
    try {
      await work()
    } catch (e) {
      setError((e as Error).message)
    }
    await reload()
    setBusy('')
  }
  const check = (result: { error: unknown }) => {
    if (result.error) throw new Error('That change was not saved. Please try again.')
  }

  const add = (files: File[]) => run('Adding photographs…', async () => {
    const failed: string[] = []
    let order = Math.max(-1, ...photos.map((p) => p.sort_order))
    for (const [i, file] of files.entries()) {
      setBusy(`Adding ${i + 1} of ${files.length}…`)
      try {
        const path = `${crypto.randomUUID()}.jpg`
        check(await db.storage.from('birthday-gallery').upload(path, await shrink(file), { contentType: 'image/jpeg', cacheControl: '31536000' }))
        const row = await db.from('gallery_images').insert({ storage_path: path, sort_order: ++order })
        if (row.error) {
          await db.storage.from('birthday-gallery').remove([path])
          check(row)
        }
      } catch {
        failed.push(file.name)
      }
    }
    if (failed.length) throw new Error(`These could not be added: ${failed.join(', ')}. Save them as JPG or PNG and try again.`)
  })
  const move = (index: number, step: number) => run('Moving…', async () => {
    const next = [...photos]
    ;[next[index], next[index + step]] = [next[index + step], next[index]]
    for (const [i, p] of next.entries()) {
      if (p.sort_order !== i) check(await db.from('gallery_images').update({ sort_order: i }).eq('id', p.id))
    }
  })

  return (
    <div>
      <label className={`btn-primary cursor-pointer focus-within:outline-3 focus-within:outline-offset-3 focus-within:outline-rose ${busy ? 'pointer-events-none opacity-50' : ''}`}>
        {busy ? <Spinner /> : <ImagePlus aria-hidden />}{busy || 'Add photographs'}
        <input type="file" accept="image/*" multiple className="sr-only" disabled={!!busy}
          onChange={(e) => { const files = [...(e.target.files ?? [])]; e.target.value = ''; if (files.length) void add(files) }} />
      </label>
      <p className="mt-3 text-base text-muted">Photographs are public as soon as you add them. The starred one appears on the home page.</p>
      {error && <div className="mt-5"><Notice kind="error">{error}</Notice></div>}
      {!photos.length && <p className="py-12 text-center text-muted">No photographs yet.</p>}
      <ol className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {photos.map((p, i) => (
          <li key={p.id} className="overflow-hidden rounded-3xl border border-gold/30 bg-white">
            <img src={photoUrl(p.storage_path)} alt={p.caption || `Photograph ${i + 1}`} loading="lazy" className="aspect-4/3 w-full bg-cream object-contain" />
            <div className="p-4">
              <input className="field" aria-label={`Caption for photograph ${i + 1}`} placeholder="Add a caption" maxLength={200} defaultValue={p.caption} disabled={!!busy}
                onBlur={(e) => { const caption = e.target.value.trim(); if (caption !== p.caption) void run('Saving…', async () => check(await db.from('gallery_images').update({ caption }).eq('id', p.id))) }} />
              <div className="mt-3 flex justify-between text-plum">
                {([['Move earlier', ArrowUp, () => move(i, -1), i === 0], ['Move later', ArrowDown, () => move(i, 1), i === photos.length - 1],
                  [p.is_featured ? 'Shown on the home page' : 'Show on the home page', Star, () => run('Saving…', async () => check(await db.rpc('set_featured_image', { p_id: p.id }))), p.is_featured],
                  ['Delete photograph', Trash2, () => setRemoving(p), false]] as const).map(([label, Icon, action, off]) => (
                  <button key={label} aria-label={label} title={label} disabled={!!busy || off} onClick={action}
                    className={`grid size-12 cursor-pointer place-items-center rounded-full hover:bg-cream disabled:pointer-events-none ${off && Icon !== Star ? 'opacity-30' : ''}`}>
                    <Icon aria-hidden className={Icon === Star && p.is_featured ? 'fill-gold text-gold' : ''} />
                  </button>
                ))}
              </div>
            </div>
          </li>
        ))}
      </ol>
      {removing && (
        <Confirm title="Delete this photograph?" action="Delete" busy={!!busy} onClose={() => setRemoving(null)}
          onConfirm={() => run('Deleting…', async () => {
            check(await db.storage.from('birthday-gallery').remove([removing.storage_path]))
            check(await db.from('gallery_images').delete().eq('id', removing.id))
          }).then(() => setRemoving(null))}>
          It will disappear from the gallery straight away.
        </Confirm>
      )}
    </div>
  )
}
