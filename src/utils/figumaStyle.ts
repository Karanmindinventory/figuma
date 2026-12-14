import { type Editor, type JsonObject, type TLShape, type TLShapePartial } from 'tldraw'

export type FigumaStrokeStyle = 'solid' | 'dashed' | 'dotted'

export type FigumaBlendMode =
  | 'normal'
  | 'multiply'
  | 'screen'
  | 'overlay'
  | 'darken'
  | 'lighten'
  | 'color-dodge'
  | 'color-burn'
  | 'hard-light'
  | 'soft-light'
  | 'difference'
  | 'exclusion'

export interface FigumaStyleMeta {
  fillColor?: string
  fillOpacity?: number
  fillVisible?: boolean
  strokeColor?: string
  strokeOpacity?: number
  strokeWidth?: number
  strokeStyle?: FigumaStrokeStyle
  strokeVisible?: boolean
  cornerRadius?: number
  scaleX?: number
  scaleY?: number
  blendMode?: FigumaBlendMode
}

export const BLEND_MODE_OPTIONS: { value: FigumaBlendMode; label: string }[] = [
  { value: 'normal', label: 'Pass through' },
  { value: 'multiply', label: 'Multiply' },
  { value: 'screen', label: 'Screen' },
  { value: 'overlay', label: 'Overlay' },
  { value: 'darken', label: 'Darken' },
  { value: 'lighten', label: 'Lighten' },
  { value: 'color-dodge', label: 'Color dodge' },
  { value: 'color-burn', label: 'Color burn' },
  { value: 'hard-light', label: 'Hard light' },
  { value: 'soft-light', label: 'Soft light' },
  { value: 'difference', label: 'Difference' },
  { value: 'exclusion', label: 'Exclusion' },
]

const TLDRAW_HEX_MAP: Record<string, string> = {
  black: '#1D1D1D',
  grey: '#9CA3AF',
  'light-violet': '#E0AAFF',
  violet: '#AE3EC9',
  blue: '#4465E9',
  'light-blue': '#4BA1F1',
  yellow: '#F1AC4B',
  orange: '#E16919',
  green: '#099268',
  'light-green': '#4CB05E',
  'light-red': '#F87777',
  red: '#E03131',
  white: '#FFFFFF',
}

export function getFigumaMeta(shape: TLShape): FigumaStyleMeta | undefined {
  const meta = shape.meta as Record<string, unknown> | undefined
  if (!meta || typeof meta !== 'object') return undefined
  const figuma = meta.figuma
  if (!figuma || typeof figuma !== 'object') return undefined
  return figuma as FigumaStyleMeta
}

export function getResolvedFigumaStyle(shape: TLShape): Required<FigumaStyleMeta> {
  const existing = getFigumaMeta(shape)
  const props = shape.props as Record<string, unknown>

  const rawColor = typeof props.color === 'string' ? props.color : 'black'
  const mappedStroke = TLDRAW_HEX_MAP[rawColor] ?? '#000000'
  const rawFill = typeof props.fill === 'string' ? props.fill : 'none'
  const hasNativeFill = rawFill !== 'none'
  const isFrame = shape.type === 'frame'

  const dash = typeof props.dash === 'string' ? props.dash : 'solid'
  const defaultStrokeStyle: FigumaStrokeStyle =
    dash === 'dashed' ? 'dashed' : dash === 'dotted' ? 'dotted' : 'solid'

  const flipX = Boolean(props.flipX)
  const flipY = Boolean(props.flipY)

  return {
    fillColor: existing?.fillColor ?? (isFrame ? '#FFFFFF' : hasNativeFill ? mappedStroke : '#D9D9D9'),
    fillOpacity: existing?.fillOpacity ?? 100,
    fillVisible: existing?.fillVisible ?? (isFrame || hasNativeFill),
    strokeColor: existing?.strokeColor ?? (isFrame ? '#D4D4D8' : mappedStroke),
    strokeOpacity: existing?.strokeOpacity ?? 100,
    strokeWidth: existing?.strokeWidth ?? (isFrame ? 1 : 2),
    strokeStyle: existing?.strokeStyle ?? defaultStrokeStyle,
    strokeVisible: existing?.strokeVisible ?? !isFrame,
    cornerRadius: existing?.cornerRadius ?? 0,
    scaleX: existing?.scaleX ?? (flipX ? -1 : 1),
    scaleY: existing?.scaleY ?? (flipY ? -1 : 1),
    blendMode: existing?.blendMode ?? 'normal',
  }
}

export function updateShapesFigumaMeta(
  editor: Editor,
  shapes: TLShape[],
  patch: Partial<FigumaStyleMeta>,
  historyMark?: string
): void {
  if (editor.getIsReadonly() || shapes.length === 0) return
  if (historyMark) {
    editor.markHistoryStoppingPoint(historyMark)
  }
  editor.updateShapes(
    shapes.map((shape) => {
      const current = getResolvedFigumaStyle(shape)
      const next: FigumaStyleMeta = { ...current, ...patch }
      const shouldSyncDash =
        patch.strokeStyle !== undefined &&
        (shape.type === 'line' || shape.type === 'draw' || shape.type === 'arrow')
      return {
        id: shape.id,
        type: shape.type,
        ...(shouldSyncDash ? { props: { dash: patch.strokeStyle } } : {}),
        meta: {
          ...shape.meta,
          figuma: next as unknown as JsonObject,
        },
      }
    }) as unknown as TLShapePartial[]
  )
}

export function getStrokeDashArray(
  style: FigumaStrokeStyle,
  strokeWidth: number
): string | undefined {
  const w = Math.max(1, strokeWidth)
  if (style === 'dashed') {
    return `${Math.max(4, w * 3)} ${Math.max(3, w * 2)}`
  }
  if (style === 'dotted') {
    return `0 ${Math.max(3.5, w * 2.2)}`
  }
  return undefined
}

export function normalizeHex(input: string): string | null {
  const cleaned = input.trim().replace(/^#/, '')
  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
    return (
      '#' +
      cleaned
        .split('')
        .map((c) => c + c)
        .join('')
        .toUpperCase()
    )
  }
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    return '#' + cleaned.toUpperCase()
  }
  return null
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const norm = normalizeHex(hex) ?? '#000000'
  const num = parseInt(norm.slice(1), 16)
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  }
}

export function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (n: number) =>
    Math.max(0, Math.min(255, Math.round(n)))
      .toString(16)
      .padStart(2, '0')
      .toUpperCase()
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`
}

export function rgbToHsv(
  r: number,
  g: number,
  b: number
): { h: number; s: number; v: number } {
  const rn = r / 255
  const gn = g / 255
  const bn = b / 255
  const max = Math.max(rn, gn, bn)
  const min = Math.min(rn, gn, bn)
  const d = max - min
  let h = 0
  if (d !== 0) {
    if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0)) / 6
    else if (max === gn) h = ((bn - rn) / d + 2) / 6
    else h = ((rn - gn) / d + 4) / 6
  }
  const s = max === 0 ? 0 : d / max
  return { h: h * 360, s: s * 100, v: max * 100 }
}

export function hsvToRgb(
  h: number,
  s: number,
  v: number
): { r: number; g: number; b: number } {
  const hn = (((h % 360) + 360) % 360) / 60
  const sn = Math.max(0, Math.min(100, s)) / 100
  const vn = Math.max(0, Math.min(100, v)) / 100
  const c = vn * sn
  const x = c * (1 - Math.abs((hn % 2) - 1))
  const m = vn - c
  let r: number
  let g: number
  let b: number
  if (hn < 1) [r, g, b] = [c, x, 0]
  else if (hn < 2) [r, g, b] = [x, c, 0]
  else if (hn < 3) [r, g, b] = [0, c, x]
  else if (hn < 4) [r, g, b] = [0, x, c]
  else if (hn < 5) [r, g, b] = [x, 0, c]
  else [r, g, b] = [c, 0, x]
  return {
    r: Math.round((r + m) * 255),
    g: Math.round((g + m) * 255),
    b: Math.round((b + m) * 255),
  }
}

export function hexToHsv(hex: string): { h: number; s: number; v: number } {
  const { r, g, b } = hexToRgb(hex)
  return rgbToHsv(r, g, b)
}

export function hsvToHex(h: number, s: number, v: number): string {
  const { r, g, b } = hsvToRgb(h, s, v)
  return rgbToHex(r, g, b)
}

export function radToDeg(rad: number): number {
  const deg = (rad * 180) / Math.PI
  const normalized = ((deg % 360) + 360) % 360
  const signed = normalized > 180 ? normalized - 360 : normalized
  return Math.round(signed * 100) / 100
}

export function getPolygonPointsList(
  sides: number,
  w: number,
  h: number
): { x: number; y: number }[] {
  const cx = w / 2
  const cy = h / 2
  const rx = w / 2
  const ry = h / 2
  const pts: { x: number; y: number }[] = []
  for (let i = 0; i < sides; i++) {
    const angle = (i * 2 * Math.PI) / sides - Math.PI / 2
    pts.push({ x: cx + rx * Math.cos(angle), y: cy + ry * Math.sin(angle) })
  }
  return pts
}

export function getStarPointsList(w: number, h: number): { x: number; y: number }[] {
  const cx = w / 2
  const cy = h / 2
  const outerRx = w / 2
  const outerRy = h / 2
  const innerRx = outerRx * 0.382
  const innerRy = outerRy * 0.382
  const pts: { x: number; y: number }[] = []
  for (let i = 0; i < 10; i++) {
    const angle = (i * Math.PI) / 5 - Math.PI / 2
    const rx = i % 2 === 0 ? outerRx : innerRx
    const ry = i % 2 === 0 ? outerRy : innerRy
    pts.push({ x: cx + rx * Math.cos(angle), y: cy + ry * Math.sin(angle) })
  }
  return pts
}

export function buildRoundedPolygonPath(
  points: { x: number; y: number }[],
  radius: number
): string {
  const n = points.length
  if (n < 3) return ''
  if (radius <= 0) {
    return `${points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ')} Z`
  }
  const commands: string[] = []
  for (let i = 0; i < n; i++) {
    const prev = points[(i - 1 + n) % n]
    const curr = points[i]
    const next = points[(i + 1) % n]
    const dx1 = prev.x - curr.x
    const dy1 = prev.y - curr.y
    const dx2 = next.x - curr.x
    const dy2 = next.y - curr.y
    const len1 = Math.hypot(dx1, dy1)
    const len2 = Math.hypot(dx2, dy2)
    if (len1 === 0 || len2 === 0) {
      commands.push(`${i === 0 ? 'M' : 'L'} ${curr.x} ${curr.y}`)
      continue
    }
    const d = Math.min(radius, len1 * 0.48, len2 * 0.48)
    const startX = curr.x + (dx1 / len1) * d
    const startY = curr.y + (dy1 / len1) * d
    const endX = curr.x + (dx2 / len2) * d
    const endY = curr.y + (dy2 / len2) * d
    commands.push(`${i === 0 ? 'M' : 'L'} ${startX} ${startY}`)
    commands.push(`Q ${curr.x} ${curr.y} ${endX} ${endY}`)
  }
  commands.push('Z')
  return commands.join(' ')
}

export function degToRad(deg: number): number {
  return (deg * Math.PI) / 180
}
