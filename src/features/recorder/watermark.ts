export const loadWatermarkFont = () => document.fonts.load('600 40px "Fraunces Variable"').catch(() => [])

/** Drawn into every recorded frame, and on the live preview with the same code. */
export function drawWatermark(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const portrait = h > w
  const size = Math.round(portrait ? w * 0.054 : h * 0.052)
  // The full name is too long for one readable line on an upright phone.
  const lines = portrait ? ['MRS ADETOOKE ABIODUN', 'ADEREMI ORISI @60'] : ['MRS ADETOOKE ABIODUN ADEREMI ORISI @60']
  ctx.save()
  ctx.font = `600 ${size}px "Fraunces Variable", Georgia, serif`
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'center'
  const boxW = Math.min(Math.max(...lines.map((line) => ctx.measureText(line).width)) + size * 4.6, w * 0.94)
  const lineH = size * 1.2
  const boxH = size * 1.1 + lineH * lines.length
  const x = (w - boxW) / 2
  const y = h - boxH - Math.round(h * 0.035)
  const mid = y + boxH / 2

  ctx.beginPath()
  ctx.roundRect(x, y, boxW, boxH, size * 1.15)
  ctx.fillStyle = 'rgba(35, 10, 34, 0.68)'
  ctx.fill()
  ctx.lineWidth = Math.max(1.5, size * 0.07)
  ctx.strokeStyle = 'rgba(234, 211, 160, 0.9)'
  ctx.stroke()

  const gold = ctx.createLinearGradient(x, 0, x + boxW, 0)
  gold.addColorStop(0, '#d8b565')
  gold.addColorStop(0.5, '#fff0c9')
  gold.addColorStop(1, '#d8b565')
  ctx.fillStyle = gold
  lines.forEach((line, i) => ctx.fillText(line, w / 2, mid + size * 0.05 + (i - (lines.length - 1) / 2) * lineH, boxW - size * 3.8))

  // A small birthday candle at each end.
  for (const cx of [x + size * 1.15, x + boxW - size * 1.15]) {
    ctx.fillStyle = '#f3c9d3'
    ctx.fillRect(cx - size * 0.13, mid - size * 0.12, size * 0.26, size * 0.68)
    ctx.fillStyle = '#ffd977'
    ctx.beginPath()
    ctx.ellipse(cx, mid - size * 0.42, size * 0.13, size * 0.24, 0, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.restore()
}
