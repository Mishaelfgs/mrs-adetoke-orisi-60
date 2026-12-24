import { Film, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Spinner } from '../../components/ui'
import type { Clip } from '../../lib/drafts'

/** Watermarks a chosen file on this device. The original is never sent. */
export function VideoImport({ file, onDone, onCancel, onError }: {
  file: File; onDone: (clip: Clip) => void; onCancel: () => void; onError: (message: string) => void
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [percent, setPercent] = useState<number | null>(null)
  const report = useRef({ onDone, onError })
  useEffect(() => { report.current = { onDone, onError } })

  useEffect(() => {
    const controller = new AbortController(), { signal } = controller
    let lock: WakeLockSentinel | undefined
    const run = async () => {
      const { addWatermark, VideoFileError } = await import('./convert').catch(() => {
        throw new Error('The connection was lost. Please check your internet, then choose your video again.')
      })
      if (signal.aborted) return
      void navigator.wakeLock?.request('screen').then((l) => { if (signal.aborted) void l.release(); else lock = l }).catch(() => {})
      try {
        const clip = await addWatermark(file, canvas.current!, signal, setPercent)
        report.current.onDone(clip)
      } catch (error) {
        if (signal.aborted || error instanceof VideoFileError) throw error
        console.error(error)
        throw new Error('Something went wrong while preparing that video. Please choose it again.', { cause: error })
      }
    }
    run().catch((e: Error) => { if (!signal.aborted) report.current.onError(e.message) })
    return () => {
      controller.abort()
      void lock?.release().catch(() => {})
    }
  }, [file])

  return (
    <div>
      <canvas ref={canvas} aria-hidden className={`mx-auto max-h-[56svh] max-w-full rounded-2xl bg-night ${percent === null ? 'hidden' : ''}`} />
      <p className="mt-4 flex items-center justify-center gap-2 text-base text-muted">
        <Film className="size-5 shrink-0" aria-hidden /><span className="min-w-0 truncate">{file.name}</span>
      </p>
      <p className="mt-4 flex items-center justify-center gap-3 text-center" role="status">
        <Spinner />{percent === null ? 'Checking your video…' : 'Adding the birthday watermark. Please keep this page open.'}
      </p>
      {percent !== null && (
        <>
          <div className="mt-4 h-3 overflow-hidden rounded-full bg-cream" role="progressbar" aria-label="Preparing your video" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
            <div className="h-full bg-rose transition-all" style={{ width: `${percent}%` }} />
          </div>
          <p className="mt-2 text-center text-base text-muted tabular-nums">{percent}%</p>
        </>
      )}
      <div className="mt-5 text-center">
        <button className="btn-line text-plum" onClick={onCancel}><X aria-hidden />Cancel</button>
      </div>
    </div>
  )
}
