import { type Editor, type JsonObject, type TLShape, type TLShapePartial } from 'tldraw'

export type FigumaStrokeStyle = 'solid' | 'dashed' | 'dotted'
export type FigumaStrokePosition = 'inside' | 'center' | 'outside'
export type FigumaStrokeJoin = 'miter' | 'bevel' | 'round'
export type FigumaStrokeCap = 'butt' | 'square' | 'round'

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

export type FigumaFillType = 'solid' | 'gradient' | 'image'
export type FigumaImageFit = 'cover' | 'contain' | 'tile' | 'scroll'
export type FigumaGradientType = 'linear' | 'radial'

export interface FigumaGradientStop {
  id: string
  position: number
  color: string
  opacity: number
}

export interface FigumaGradient {
  type: FigumaGradientType
  angle: number
  stops: FigumaGradientStop[]
}

export const DEFAULT_GRADIENT: FigumaGradient = {
  type: 'linear',
  angle: 180,
  stops: [
    { id: 'stop-0', position: 0, color: '#FFFFFF', opacity: 100 },
    { id: 'stop-1', position: 100, color: '#999999', opacity: 100 },
  ],
}

export interface FigumaImageAdjust {
  exposure: number
  contrast: number
  saturation: number
  temperature: number
  tint: number
}

export const DEFAULT_IMAGE_ADJUST: FigumaImageAdjust = {
  exposure: 0,
  contrast: 0,
  saturation: 0,
  temperature: 0,
  tint: 0,
}

export interface FigumaFillLayer {
  id: string
  type: FigumaFillType
  color: string
  opacity: number
  visible: boolean
  gradient?: FigumaGradient
  imageSrc?: string
  imageFit?: FigumaImageFit
  imageAdjust?: FigumaImageAdjust
  imageOffsetX?: number
  imageOffsetY?: number
  imageScale?: number
}

export type FigumaTextCase = 'none' | 'uppercase' | 'lowercase' | 'title' | 'camel'
export type FigumaTextVerticalAlign = 'top' | 'middle' | 'bottom'

export interface FigumaStyleMeta {
  fills?: FigumaFillLayer[]
  fillType?: FigumaFillType
  fillColor?: string
  fillOpacity?: number
  fillVisible?: boolean
  fillGradient?: FigumaGradient
  fillImageSrc?: string
  fillImageFit?: FigumaImageFit
  fillImageAdjust?: FigumaImageAdjust
  fillImageOffsetX?: number
  fillImageOffsetY?: number
  fillImageScale?: number
  strokeColor?: string
  strokeOpacity?: number
  strokeWidth?: number
  strokeStyle?: FigumaStrokeStyle
  strokePosition?: FigumaStrokePosition
  strokeJoin?: FigumaStrokeJoin
  strokeCap?: FigumaStrokeCap
  strokeDashLength?: number
  strokeDashGap?: number
  strokeVisible?: boolean
  strokeType?: 'solid' | 'gradient'
  strokeGradient?: FigumaGradient
  cornerRadius?: number
  cornerRadiusTopLeft?: number
  cornerRadiusTopRight?: number
  cornerRadiusBottomRight?: number
  cornerRadiusBottomLeft?: number
  scaleX?: number
  scaleY?: number
  blendMode?: FigumaBlendMode
  fontFamily?: string
  fontWeight?: number
  fontSize?: number
  lineHeight?: number
  letterSpacing?: number
  textCase?: FigumaTextCase
  textVerticalAlign?: FigumaTextVerticalAlign
  rowGap?: number
  colGap?: number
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

  const isText = shape.type === 'text'
  const rawFont = typeof props.font === 'string' ? props.font : 'sans'
  const defaultFontFamily =
    rawFont === 'serif'
      ? 'Georgia, serif'
      : rawFont === 'mono'
        ? 'JetBrains Mono, monospace'
        : 'Inter, sans-serif'
  const rawScale = typeof props.scale === 'number' ? props.scale : 1
  const defaultFontSize = Math.round(24 * rawScale)

  const legacyFillType = existing?.fillType ?? 'solid'
  const legacyFillColor =
    existing?.fillColor ??
    (isFrame ? '#FFFFFF' : isText ? mappedStroke : hasNativeFill ? mappedStroke : '#D9D9D9')
  const legacyFillOpacity = existing?.fillOpacity ?? 100
  const legacyFillVisible = existing?.fillVisible ?? (isFrame || isText || hasNativeFill)
  const legacyGradient = existing?.fillGradient ?? DEFAULT_GRADIENT
  const legacyImageSrc = existing?.fillImageSrc ?? ''
  const legacyImageFit = existing?.fillImageFit ?? 'cover'
  const legacyImageAdjust = existing?.fillImageAdjust ?? DEFAULT_IMAGE_ADJUST
  const legacyImageOffsetX = existing?.fillImageOffsetX ?? 50
  const legacyImageOffsetY = existing?.fillImageOffsetY ?? 50
  const legacyImageScale = existing?.fillImageScale ?? 100

  const fills: FigumaFillLayer[] =
    existing?.fills !== undefined
      ? existing.fills
      : legacyFillVisible
        ? [
          {
            id: 'fill-0',
            type: legacyFillType,
            color: legacyFillColor,
            opacity: legacyFillOpacity,
            visible: true,
            gradient: legacyGradient,
            imageSrc: legacyImageSrc,
            imageFit: legacyImageFit,
            imageAdjust: legacyImageAdjust,
            imageOffsetX: legacyImageOffsetX,
            imageOffsetY: legacyImageOffsetY,
            imageScale: legacyImageScale,
          },
        ]
        : []

  const primaryFill = fills.find((f) => f.visible) ?? fills[0]

  return {
    fills,
    fillType: primaryFill?.type ?? legacyFillType,
    fillColor: primaryFill?.color ?? legacyFillColor,
    fillOpacity: primaryFill?.opacity ?? legacyFillOpacity,
    fillVisible: fills.some((f) => f.visible),
    fillGradient: primaryFill?.gradient ?? legacyGradient,
    fillImageSrc: primaryFill?.imageSrc ?? legacyImageSrc,
    fillImageFit: primaryFill?.imageFit ?? legacyImageFit,
    fillImageAdjust: primaryFill?.imageAdjust ?? legacyImageAdjust,
    fillImageOffsetX: primaryFill?.imageOffsetX ?? legacyImageOffsetX,
    fillImageOffsetY: primaryFill?.imageOffsetY ?? legacyImageOffsetY,
    fillImageScale: primaryFill?.imageScale ?? legacyImageScale,
    strokeColor: existing?.strokeColor ?? (isFrame ? '#D4D4D8' : mappedStroke),
    strokeOpacity: existing?.strokeOpacity ?? 100,
    strokeWidth: existing?.strokeWidth ?? (isFrame ? 1 : 2),
    strokeStyle: existing?.strokeStyle ?? defaultStrokeStyle,
    strokePosition: existing?.strokePosition ?? 'center',
    strokeJoin: existing?.strokeJoin ?? 'miter',
    strokeCap: existing?.strokeCap ?? 'butt',
    strokeDashLength: existing?.strokeDashLength ?? 8,
    strokeDashGap: existing?.strokeDashGap ?? 6,
    strokeVisible: existing?.strokeVisible ?? (!isFrame && shape.type !== 'image'),
    strokeType: existing?.strokeType ?? 'solid',
    strokeGradient: existing?.strokeGradient ?? DEFAULT_GRADIENT,
    cornerRadius: existing?.cornerRadius ?? 0,
    cornerRadiusTopLeft: existing?.cornerRadiusTopLeft ?? (existing?.cornerRadius ?? 0),
    cornerRadiusTopRight: existing?.cornerRadiusTopRight ?? (existing?.cornerRadius ?? 0),
    cornerRadiusBottomRight: existing?.cornerRadiusBottomRight ?? (existing?.cornerRadius ?? 0),
    cornerRadiusBottomLeft: existing?.cornerRadiusBottomLeft ?? (existing?.cornerRadius ?? 0),
    scaleX: existing?.scaleX ?? (flipX ? -1 : 1),
    scaleY: existing?.scaleY ?? (flipY ? -1 : 1),
    blendMode: existing?.blendMode ?? 'normal',
    fontFamily: existing?.fontFamily ?? defaultFontFamily,
    fontWeight: existing?.fontWeight ?? 400,
    fontSize: existing?.fontSize ?? defaultFontSize,
    lineHeight: existing?.lineHeight ?? 140,
    letterSpacing: existing?.letterSpacing ?? 0,
    textCase: existing?.textCase ?? 'none',
    textVerticalAlign: existing?.textVerticalAlign ?? 'top',
    rowGap: existing?.rowGap ?? 0,
    colGap: existing?.colGap ?? 0,
  }
}

export function applyTextCase(text: string, textCase: FigumaTextCase): string {
  switch (textCase) {
    case 'uppercase':
      return text.toUpperCase()
    case 'lowercase':
      return text.toLowerCase()
    case 'title':
      return text.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase())
    case 'camel':
      return text
        .split('\n')
        .map((line) => {
          let wordIdx = 0
          return line.replace(/\S+/g, (word) => {
            const transformed =
              wordIdx === 0
                ? word.toLowerCase()
                : word.charAt(0).toUpperCase() + word.slice(1).toLowerCase()
            wordIdx += 1
            return transformed
          })
        })
        .join('\n')
    default:
      return text
  }
}

export function transformRichTextCase(richText: unknown, textCase: FigumaTextCase): unknown {
  if (!richText || typeof richText !== 'object') return richText
  if (Array.isArray(richText)) {
    return richText.map((item) => transformRichTextCase(item, textCase))
  }
  const node = richText as Record<string, unknown>
  const next: Record<string, unknown> = { ...node }
  if (node.type === 'text' && typeof node.text === 'string') {
    next.text = applyTextCase(node.text, textCase)
  }
  if (Array.isArray(node.content)) {
    next.content = node.content.map((child) => transformRichTextCase(child, textCase))
  }
  return next
}

export function getImageFilterCss(adjust: FigumaImageAdjust): string {
  const brightness = Math.max(0.1, 1 + adjust.exposure / 100)
  const contrast = Math.max(0.1, 1 + adjust.contrast / 100)
  const saturate = Math.max(0, 1 + adjust.saturation / 100)
  const sepia = adjust.temperature > 0 ? (adjust.temperature / 100) * 0.6 : 0
  const hueRotate = adjust.tint * 1.8 + (adjust.temperature < 0 ? adjust.temperature * 0.45 : 0)
  return `brightness(${brightness.toFixed(2)}) contrast(${contrast.toFixed(2)}) saturate(${saturate.toFixed(2)}) sepia(${sepia.toFixed(2)}) hue-rotate(${hueRotate.toFixed(1)}deg)`
}

export function buildCssGradient(gradient: FigumaGradient, barOnly = false): string {
  const sorted = [...gradient.stops].sort((a, b) => a.position - b.position)
  const stopsCss = sorted
    .map((s) => {
      const rgb = hexToRgb(s.color)
      const alpha = Math.max(0, Math.min(1, s.opacity / 100))
      return `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${alpha}) ${s.position}%`
    })
    .join(', ')
  if (barOnly) {
    return `linear-gradient(90deg, ${stopsCss})`
  }
  if (gradient.type === 'radial') {
    return `radial-gradient(circle, ${stopsCss})`
  }
  return `linear-gradient(${gradient.angle}deg, ${stopsCss})`
}

export function getSvgLinearGradientCoords(angleDeg: number): {
  x1: string
  y1: string
  x2: string
  y2: string
} {
  const rad = ((angleDeg - 90) * Math.PI) / 180
  const dx = Math.cos(rad) * 0.5
  const dy = Math.sin(rad) * 0.5
  return {
    x1: `${((0.5 - dx) * 100).toFixed(2)}%`,
    y1: `${((0.5 - dy) * 100).toFixed(2)}%`,
    x2: `${((0.5 + dx) * 100).toFixed(2)}%`,
    y2: `${((0.5 + dy) * 100).toFixed(2)}%`,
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
  strokeWidth: number,
  dashLength?: number,
  dashGap?: number
): string | undefined {
  const w = Math.max(1, strokeWidth)
  if (style === 'dashed') {
    const d = dashLength && dashLength > 0 ? dashLength : Math.max(4, w * 3)
    const g = dashGap && dashGap > 0 ? dashGap : Math.max(3, w * 2)
    return `${d} ${g}`
  }
  if (style === 'dotted') {
    const g = dashGap && dashGap > 0 ? dashGap : Math.max(3.5, w * 2.2)
    return `0 ${g}`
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
  else[r, g, b] = [c, 0, x]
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

export interface ClampedCornerRadii {
  tl: number
  tr: number
  br: number
  bl: number
  isUniform: boolean
}

export function getClampedCornerRadii(
  style: Pick<
    FigumaStyleMeta,
    | 'cornerRadius'
    | 'cornerRadiusTopLeft'
    | 'cornerRadiusTopRight'
    | 'cornerRadiusBottomRight'
    | 'cornerRadiusBottomLeft'
  >,
  w: number,
  h: number
): ClampedCornerRadii {
  const base = Math.max(0, style.cornerRadius ?? 0)
  let tl = Math.max(0, style.cornerRadiusTopLeft ?? base)
  let tr = Math.max(0, style.cornerRadiusTopRight ?? base)
  let br = Math.max(0, style.cornerRadiusBottomRight ?? base)
  let bl = Math.max(0, style.cornerRadiusBottomLeft ?? base)

  const f = Math.min(
    1,
    tl + tr > 0 ? w / (tl + tr) : 1,
    bl + br > 0 ? w / (bl + br) : 1,
    tl + bl > 0 ? h / (tl + bl) : 1,
    tr + br > 0 ? h / (tr + br) : 1
  )
  tl *= f
  tr *= f
  br *= f
  bl *= f

  const isUniform = tl === tr && tr === br && br === bl
  return { tl, tr, br, bl, isUniform }
}

export function buildRoundedRectPath(
  w: number,
  h: number,
  tl: number,
  tr: number,
  br: number,
  bl: number
): string {
  return [
    `M ${tl} 0`,
    `L ${w - tr} 0`,
    tr > 0 ? `A ${tr} ${tr} 0 0 1 ${w} ${tr}` : `L ${w} 0`,
    `L ${w} ${h - br}`,
    br > 0 ? `A ${br} ${br} 0 0 1 ${w - br} ${h}` : `L ${w} ${h}`,
    `L ${bl} ${h}`,
    bl > 0 ? `A ${bl} ${bl} 0 0 1 0 ${h - bl}` : `L 0 ${h}`,
    `L 0 ${tl}`,
    tl > 0 ? `A ${tl} ${tl} 0 0 1 ${tl} 0` : `L 0 0`,
    'Z',
  ].join(' ')
}

export function updateShapeImageScrollOffset(
  editor: Editor,
  shapeId: TLShape['id'],
  offsetX: number,
  offsetY: number,
  layerId?: string
): void {
  const shape = editor.getShape(shapeId)
  if (!shape) return
  const meta = (shape.meta ?? {}) as Record<string, unknown>
  const existing = (meta.figuma ?? {}) as FigumaStyleMeta
  const style = getResolvedFigumaStyle(shape)
  const nextFills = style.fills.map((f, idx) => {
    const matches = layerId ? f.id === layerId : idx === 0
    if (!matches) return f
    return { ...f, imageOffsetX: offsetX, imageOffsetY: offsetY }
  })
  const nextFiguma: FigumaStyleMeta = {
    ...existing,
    fills: nextFills,
    fillImageOffsetX: offsetX,
    fillImageOffsetY: offsetY,
  }
  editor.updateShape({
    id: shape.id,
    type: shape.type,
    meta: {
      ...meta,
      figuma: nextFiguma as unknown as JsonObject,
    },
  } as TLShapePartial)
}
