import QRCode from 'qrcode'

export type QrCodeStyle = 'classic' | 'rounded' | 'dots' | 'diamond' | 'framed'

export const QR_STYLE_OPTIONS: Array<{ id: QrCodeStyle; label: string }> = [
  { id: 'classic', label: 'Classic' },
  { id: 'rounded', label: 'Rounded' },
  { id: 'dots', label: 'Dots' },
  { id: 'diamond', label: 'Diamond' },
  { id: 'framed', label: 'Framed' },
]

export interface QrCodeSvgOptions {
  size?: number
  margin?: number
  style?: QrCodeStyle
  darkColor?: string
  darkOpacity?: number
  lightColor?: string
  lightOpacity?: number
}

function clampOpacity(val: number | undefined, fallback: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback
  return Math.max(0, Math.min(100, Math.round(val))) / 100
}

function isFinderModule(row: number, col: number, count: number): boolean {
  const inTopLeft = row < 7 && col < 7
  const inTopRight = row < 7 && col >= count - 7
  const inBottomLeft = row >= count - 7 && col < 7
  return inTopLeft || inTopRight || inBottomLeft
}

function renderFinderEye(
  x: number,
  y: number,
  darkAttr: string,
  lightAttr: string | null,
  rounded: boolean
): string {
  const outerR = rounded ? '1.6' : '0'
  const innerR = rounded ? '0.9' : '0'
  const bgCutout = lightAttr
    ? `<rect x="${x + 1}" y="${y + 1}" width="5" height="5" rx="${rounded ? '1.0' : '0'}" ${lightAttr}/>`
    : ''
  // Use evenodd path if transparent bg, or layered rects if opaque/semi-opaque bg
  if (!lightAttr) {
    return (
      `<path d="M${x} ${y}h7v7h-7zM${x + 1} ${y + 1}v5h5v-5z" fill-rule="evenodd" ${darkAttr}/>` +
      `<rect x="${x + 2}" y="${y + 2}" width="3" height="3" rx="${innerR}" ${darkAttr}/>`
    )
  }
  return (
    `<rect x="${x}" y="${y}" width="7" height="7" rx="${outerR}" ${darkAttr}/>` +
    bgCutout +
    `<rect x="${x + 2}" y="${y + 2}" width="3" height="3" rx="${innerR}" ${darkAttr}/>`
  )
}

/**
 * Generates a scannable, self-contained SVG QR code string for any URL or text,
 * supporting 5 visual styles and independent foreground/background opacity.
 */
export async function generateQrCodeSvg(
  text: string,
  opts: QrCodeSvgOptions = {}
): Promise<string> {
  const payload = text.trim()
  if (!payload) {
    throw new Error('Enter a URL or text to generate a QR code.')
  }

  const style: QrCodeStyle = opts.style ?? 'classic'
  const size = Math.max(64, Math.min(1024, Math.round(opts.size ?? 220)))
  const margin = opts.margin ?? 2
  const darkColor = opts.darkColor ?? '#0F172A'
  const lightColor = opts.lightColor ?? '#FFFFFF'
  const darkAlpha = clampOpacity(opts.darkOpacity, 100)
  const lightAlpha = clampOpacity(opts.lightOpacity, 100)

  const darkAttr =
    darkAlpha < 1 ? `fill="${darkColor}" fill-opacity="${darkAlpha}"` : `fill="${darkColor}"`
  const lightAttr =
    lightAlpha <= 0
      ? null
      : lightAlpha < 1
        ? `fill="${lightColor}" fill-opacity="${lightAlpha}"`
        : `fill="${lightColor}"`

  const qr = QRCode.create(payload, { errorCorrectionLevel: 'M' })
  const count = qr.modules.size
  const totalUnits = count + margin * 2
  const isFramed = style === 'framed'
  const footerUnits = isFramed ? Math.max(5, Math.round(totalUnits * 0.18)) : 0
  const vbH = totalUnits + footerUnits
  const outH = isFramed ? Math.round((size * vbH) / totalUnits) : size

  const parts: string[] = []
  if (lightAttr) {
    parts.push(
      `<rect x="0" y="0" width="${totalUnits}" height="${vbH}" rx="${isFramed ? '2.5' : '0'}" ${lightAttr}/>`
    )
  }

  if (isFramed) {
    parts.push(
      `<rect x="0.35" y="0.35" width="${totalUnits - 0.7}" height="${vbH - 0.7}" rx="2.5" fill="none" stroke="${darkColor}" stroke-opacity="${Math.max(0.2, darkAlpha * 0.35)}" stroke-width="0.45"/>`
    )
  }

  const roundedEyes = style === 'rounded' || style === 'dots' || style === 'framed'
  parts.push(renderFinderEye(margin, margin, darkAttr, lightAttr, roundedEyes))
  parts.push(renderFinderEye(margin + count - 7, margin, darkAttr, lightAttr, roundedEyes))
  parts.push(renderFinderEye(margin, margin + count - 7, darkAttr, lightAttr, roundedEyes))

  for (let r = 0; r < count; r++) {
    for (let c = 0; c < count; c++) {
      if (isFinderModule(r, c, count)) continue
      if (!qr.modules.get(r, c)) continue
      const x = margin + c
      const y = margin + r
      if (style === 'dots') {
        parts.push(`<circle cx="${x + 0.5}" cy="${y + 0.5}" r="0.42" ${darkAttr}/>`)
      } else if (style === 'rounded' || style === 'framed') {
        parts.push(`<rect x="${x + 0.06}" y="${y + 0.06}" width="0.88" height="0.88" rx="0.28" ${darkAttr}/>`)
      } else if (style === 'diamond') {
        const cx = x + 0.5
        const cy = y + 0.5
        parts.push(
          `<polygon points="${cx},${y + 0.05} ${x + 0.95},${cy} ${cx},${y + 0.95} ${x + 0.05},${cy}" ${darkAttr}/>`
        )
      } else {
        parts.push(`<rect x="${x}" y="${y}" width="1.02" height="1.02" ${darkAttr}/>`)
      }
    }
  }

  if (isFramed) {
    const pillW = Math.round(totalUnits * 0.62)
    const pillH = Math.max(2.6, footerUnits * 0.58)
    const pillX = (totalUnits - pillW) / 2
    const pillY = totalUnits + (footerUnits - pillH) / 2 - 0.5
    const fontSize = Math.max(1.5, pillH * 0.54)
    parts.push(
      `<rect x="${pillX}" y="${pillY}" width="${pillW}" height="${pillH}" rx="${pillH / 2}" ${darkAttr}/>`
    )
    parts.push(
      `<text x="${totalUnits / 2}" y="${pillY + pillH * 0.68}" text-anchor="middle" font-family="Inter, sans-serif" font-size="${fontSize}" font-weight="700" letter-spacing="0.12" fill="${lightColor}">SCAN ME</text>`
    )
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${outH}" viewBox="0 0 ${totalUnits} ${vbH}">${parts.join('')}</svg>`
}
