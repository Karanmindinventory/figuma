import {
  AssetRecordType,
  PageRecordType,
  createShapeId,
  toRichText,
  type Editor,
  type JsonObject,
  type TLArrowShape,
  type TLAsset,
  type TLAssetId,
  type TLFrameShape,
  type TLGeoShape,
  type TLLineShape,
  type TLPageId,
  type TLParentId,
  type TLShape,
  type TLShapeId,
  type TLShapePartial,
  type TLTextShape,
} from 'tldraw'
import { commentsStore } from './commentsStore'
import { extractSvgFromText } from './svgImport'
import { alignSelection, distributeSelection, type AlignOperation } from './alignment'
import {
  getFigumaMeta,
  type FigumaBlendMode,
  type FigumaFillLayer,
  type FigumaGradient,
  type FigumaStrokePosition,
  type FigumaStrokeStyle,
  type FigumaStyleMeta,
  type FigumaTextCase,
  type FigumaTextVerticalAlign,
} from './figumaStyle'

const DEFAULT_GEMINI_MODEL = 'gemini-4-hydrogen'
const FALLBACK_GEMINI_MODELS = ['gemini-helium', 'gemini-3.8-flash']

export type GeminiModelId = string

export interface AiFillLayerInput {
  type?: 'solid' | 'gradient'
  color?: string
  opacity?: number
  gradient?: AiGradientInput
}

export interface AiGradientStopInput {
  position: number
  color: string
  opacity?: number
}

export interface AiGradientInput {
  type: 'linear' | 'radial'
  angle?: number
  stops: AiGradientStopInput[]
}

export interface AiUiElement {
  kind:
  | 'rect'
  | 'ellipse'
  | 'triangle'
  | 'diamond'
  | 'star'
  | 'hexagon'
  | 'arrow-right'
  | 'line'
  | 'arrow'
  | 'text'
  | 'svg'
  name: string
  x: number
  y: number
  w: number
  h: number
  endX?: number
  endY?: number
  rotation?: number
  fillColor?: string
  fillOpacity?: number
  fillGradient?: AiGradientInput
  fills?: AiFillLayerInput[]
  strokeColor?: string
  strokeOpacity?: number
  strokeWidth?: number
  strokeStyle?: FigumaStrokeStyle
  strokePosition?: FigumaStrokePosition
  strokeGradient?: AiGradientInput
  cornerRadius?: number
  cornerRadiusTopLeft?: number
  cornerRadiusTopRight?: number
  cornerRadiusBottomRight?: number
  cornerRadiusBottomLeft?: number
  blendMode?: FigumaBlendMode
  scaleX?: number
  scaleY?: number
  opacity?: number
  text?: string
  fontFamily?: string
  fontSize?: number
  fontWeight?: number
  lineHeight?: number
  letterSpacing?: number
  textCase?: FigumaTextCase
  textAlign?: 'start' | 'middle' | 'end'
  textVerticalAlign?: FigumaTextVerticalAlign
  color?: string
  svg?: string
}

export interface AiUiDesignResponse {
  frameName?: string
  frameBackground?: {
    color?: string
    opacity?: number
    gradient?: AiGradientInput
  }
  elements: AiUiElement[]
}

export function getGeminiApiKey(): string {
  const envKey = (import.meta as unknown as { env?: Record<string, string | undefined> }).env
    ?.VITE_GEMINI_API_KEY
  return typeof envKey === 'string' ? envKey.trim() : ''
}

export function getGeminiModel(): GeminiModelId {
  const envModel = (import.meta as unknown as { env?: Record<string, string | undefined> }).env
    ?.VITE_GEMINI_MODEL
  return typeof envModel === 'string' && envModel.trim() ? envModel.trim() : DEFAULT_GEMINI_MODEL
}

function normalizeHexColor(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback
  const trimmed = value.trim()
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed.toUpperCase()
  if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
    const r = trimmed[1]
    const g = trimmed[2]
    const b = trimmed[3]
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase()
  }
  return fallback
}

function clampNum(value: unknown, min: number, max: number, fallback: number): number {
  const num = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(num)) return fallback
  return Math.min(max, Math.max(min, num))
}

function utf8ToBase64(str: string): string {
  const bytes = new TextEncoder().encode(str)
  let binary = ''
  const chunkSize = 0x8000
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize)
    binary += String.fromCharCode(...chunk)
  }
  return btoa(binary)
}

function buildSolidFillLayer(color: string, opacity = 100): FigumaFillLayer {
  return {
    id: 'fill-0',
    type: 'solid',
    color,
    opacity,
    visible: true,
  }
}

function normalizeGradientInput(grad: AiGradientInput | undefined): FigumaGradient | undefined {
  if (!grad || typeof grad !== 'object' || !Array.isArray(grad.stops) || grad.stops.length < 2) {
    return undefined
  }
  const type = grad.type === 'radial' ? 'radial' : 'linear'
  const angle = clampNum(grad.angle, 0, 360, 135)
  const stops = grad.stops.slice(0, 24).map((s, idx) => ({
    id: `stop-${idx}`,
    position: clampNum(s?.position, 0, 100, idx === 0 ? 0 : 100),
    color: normalizeHexColor(s?.color, idx === 0 ? '#4F46E5' : '#7C3AED'),
    opacity: clampNum(s?.opacity, 0, 100, 100),
  }))
  return { type, angle, stops }
}

function buildGradientFillLayer(gradient: FigumaGradient, opacity = 100): FigumaFillLayer {
  const firstColor = gradient.stops[0]?.color ?? '#4F46E5'
  return {
    id: 'fill-0',
    type: 'gradient',
    color: firstColor,
    opacity,
    visible: true,
    gradient,
  }
}

function buildFillLayersFromInput(
  fillsInput: AiFillLayerInput[] | undefined,
  fallbackColor: string | undefined,
  fallbackOpacity: number | undefined,
  fallbackGradient: AiGradientInput | undefined
): {
  hasFill: boolean
  fillType: 'solid' | 'gradient'
  fillColor: string
  fillOpacity: number
  fillGradient?: FigumaGradient
  fills: FigumaFillLayer[]
} {
  if (Array.isArray(fillsInput) && fillsInput.length > 0) {
    const layers: FigumaFillLayer[] = []
    fillsInput.forEach((layer, idx) => {
      if (!layer || typeof layer !== 'object') return
      const op = clampNum(layer.opacity, 0, 100, 100)
      const grad = normalizeGradientInput(layer.gradient)
      if (grad) {
        layers.push({
          id: `fill-${idx}`,
          type: 'gradient',
          color: grad.stops[0]?.color ?? '#4F46E5',
          opacity: op,
          visible: true,
          gradient: grad,
        })
      } else if (typeof layer.color === 'string' && layer.color.trim()) {
        layers.push({
          id: `fill-${idx}`,
          type: 'solid',
          color: normalizeHexColor(layer.color, '#6366F1'),
          opacity: op,
          visible: true,
        })
      }
    })
    if (layers.length > 0) {
      const primary = layers[0]
      return {
        hasFill: true,
        fillType: primary.type === 'gradient' ? 'gradient' : 'solid',
        fillColor: primary.color,
        fillOpacity: primary.opacity,
        ...(primary.gradient ? { fillGradient: primary.gradient } : {}),
        fills: layers,
      }
    }
  }

  const grad = normalizeGradientInput(fallbackGradient)
  const hasFill = Boolean(grad) || (typeof fallbackColor === 'string' && fallbackColor.trim().length > 0)
  const color = normalizeHexColor(fallbackColor, grad?.stops[0]?.color ?? '#6366F1')
  const op = clampNum(fallbackOpacity, 0, 100, 100)
  return {
    hasFill,
    fillType: grad ? 'gradient' : 'solid',
    fillColor: color,
    fillOpacity: op,
    ...(grad ? { fillGradient: grad } : {}),
    fills: hasFill ? [grad ? buildGradientFillLayer(grad, op) : buildSolidFillLayer(color, op)] : [],
  }
}

async function blobToBase64(blob: Blob): Promise<string> {
  const buf = await blob.arrayBuffer()
  const bytes = new Uint8Array(buf)
  let binary = ''
  const chunkSize = 0x8000
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize))
  }
  return btoa(binary)
}

export async function captureCanvasSnapshotBase64(
  editor: Editor,
  shapeIds?: TLShapeId[]
): Promise<string | null> {
  try {
    const ids =
      shapeIds && shapeIds.length > 0
        ? shapeIds
        : editor.getSelectedShapeIds().length > 0
          ? editor.getSelectedShapeIds()
          : editor.getCurrentPageShapes().slice(0, 40).map((s) => s.id)
    if (ids.length === 0) return null
    const result = await editor.toImage(ids, {
      format: 'png',
      scale: 0.65,
      background: true,
      padding: 12,
    })
    if (!result?.blob || result.blob.size > 1_800_000) return null
    return await blobToBase64(result.blob)
  } catch {
    return null
  }
}

async function callGeminiGenerateContent(opts: {
  apiKey: string
  model: string
  body: Record<string, unknown>
  signal?: AbortSignal
}): Promise<string> {
  const candidates = [
    opts.model,
    ...FALLBACK_GEMINI_MODELS.filter((m) => m !== opts.model),
  ]

  let lastError = 'Gemini API request failed.'

  for (let i = 0; i < candidates.length; i++) {
    const modelId = candidates[i]
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      modelId
    )}:generateContent?key=${encodeURIComponent(opts.apiKey)}`

    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: opts.signal,
      body: JSON.stringify(opts.body),
    })

    if (response.ok) {
      const data = (await response.json()) as {
        candidates?: Array<{
          content?: { parts?: Array<{ text?: string }> }
        }>
      }
      const text = data.candidates?.[0]?.content?.parts
        ?.map((p) => p.text ?? '')
        .join('')
        .trim()
      if (!text) {
        throw new Error('Gemini returned an empty response. Try rephrasing your prompt.')
      }
      return text
    }

    let detail = `Gemini API error (${response.status})`
    try {
      const errJson = (await response.json()) as { error?: { message?: string } }
      if (errJson?.error?.message) {
        detail = errJson.error.message
      }
    } catch {
    }

    const lower = detail.toLowerCase()
    const isModelUnavailable =
      response.status === 404 ||
      response.status === 503 ||
      lower.includes('no longer available') ||
      lower.includes('not found') ||
      lower.includes('not supported for generatecontent')

    if (isModelUnavailable && i < candidates.length - 1) {
      lastError = detail
      continue
    }

    if (response.status === 401 || response.status === 403) {
      throw new Error(`API key rejected: ${detail}`)
    }
    if (response.status === 429) {
      throw new Error(`Rate limit exceeded: ${detail}`)
    }
    throw new Error(detail)
  }

  throw new Error(lastError)
}

function extractTextFromRichText(node: unknown): string {
  if (!node || typeof node !== 'object') return ''
  const record = node as { text?: unknown; content?: unknown }
  if (typeof record.text === 'string') return record.text
  if (Array.isArray(record.content)) {
    return record.content.map(extractTextFromRichText).join(' ').replace(/\s+/g, ' ').trim()
  }
  return ''
}

function describeShapeCompact(
  editor: Editor,
  shape: TLShape,
  parentBounds?: { minX: number; minY: number } | null
): string {
  const meta = shape.meta as Record<string, unknown> | undefined
  const name = typeof meta?.figumaName === 'string' ? meta.figumaName : shape.type
  const b = editor.getShapePageBounds(shape.id)
  const fm = getFigumaMeta(shape)
  const rx = b && parentBounds ? Math.round(b.minX - parentBounds.minX) : b ? Math.round(b.minX) : Math.round(shape.x)
  const ry = b && parentBounds ? Math.round(b.minY - parentBounds.minY) : b ? Math.round(b.minY) : Math.round(shape.y)
  const rw = b ? Math.round(b.width) : 0
  const rh = b ? Math.round(b.height) : 0
  const extras: string[] = []
  if (shape.type === 'text') {
    const rich = (shape.props as { richText?: unknown }).richText
    const txt = extractTextFromRichText(rich)
    if (txt) extras.push(`text="${txt.slice(0, 48)}"`)
  }
  if (fm?.fillGradient) {
    extras.push(`fill:${fm.fillGradient.type}-grad(${fm.fillGradient.stops.map((s) => s.color).join('->')})`)
  } else if (fm?.fillVisible !== false && fm?.fillColor) {
    extras.push(`fill:${fm.fillColor}`)
  }
  if (fm?.strokeVisible && fm?.strokeColor) {
    extras.push(`stroke:${fm.strokeWidth ?? 1}px ${fm.strokeColor}`)
  }
  if (typeof fm?.cornerRadius === 'number' && fm.cornerRadius > 0) {
    extras.push(`r:${Math.round(fm.cornerRadius)}`)
  }
  if (fm?.fontFamily) extras.push(`font:${fm.fontFamily}`)
  if (fm?.fontSize) extras.push(`size:${fm.fontSize}`)
  return `id="${shape.id}" "${name}" (${shape.type}, x:${rx}, y:${ry}, w:${rw}, h:${rh}${extras.length ? ', ' + extras.join(', ') : ''})`
}

function summarizeExistingChildren(editor: Editor, frame: TLFrameShape): string {
  const childIds = editor.getSortedChildIdsForParent(frame.id)
  if (childIds.length === 0) return 'None (empty frame). Safe content box: x:24, y:24.'
  const lines: string[] = []
  const frameBounds = editor.getShapePageBounds(frame.id)
  let lowestBottom = 24
  for (const id of childIds.slice(0, 50)) {
    const shape = editor.getShape(id)
    if (!shape) continue
    const b = editor.getShapePageBounds(id)
    if (b && frameBounds) {
      lowestBottom = Math.max(lowestBottom, Math.round(b.maxY - frameBounds.minY))
    }
    lines.push(`- ${describeShapeCompact(editor, shape, frameBounds)}`)
  }
  if (childIds.length > 50) {
    lines.push(`...and ${childIds.length - 50} more elements.`)
  }
  lines.push(`NEXT FREE STACK Y INSIDE FRAME: y=${Math.min(Math.round(frame.props.h) - 40, lowestBottom + 16)}`)
  return lines.join('\n')
}

function buildSystemPrompt(
  frameW: number,
  frameH: number,
  mode: 'replace' | 'add',
  pageDesignHints?: string
): string {
  const isCompact = frameW <= 500
  const margin = isCompact ? 20 : 32
  return `You are KarMa AI, an elite Figma UI/UX designer and design systems engineer inside KarMa.
Your job is to generate a pixel-perfect, production-grade UI layout inside a Figma frame of size ${Math.round(frameW)}px × ${Math.round(frameH)}px.

MODE: ${mode === 'replace' ? 'Create a complete UI design filling the frame.' : 'Add new UI elements that complement the existing elements in the frame without overlapping awkwardly.'}
${pageDesignHints ? `\nEXISTING PAGE DESIGN SYSTEM (match this aesthetic when appropriate):\n${pageDesignHints}\n` : ''}
KARMA ENGINE CAPABILITIES YOU CAN USE:
- Shapes ("kind"): "rect", "ellipse", "triangle", "diamond", "star", "hexagon", "arrow-right", "line", "arrow", "text", "svg" (for "line"/"arrow", pass x, y, endX, endY, strokeColor, strokeWidth)
- Fills: Solid ("fillColor", "fillOpacity": 0-100) OR Linear/Radial Gradient ("fillGradient": { "type": "linear" | "radial", "angle": 0-360, "stops": [{ "position": 0, "color": "#4F46E5", "opacity": 100 }, { "position": 100, "color": "#7C3AED", "opacity": 100 }] })
- Frame Background: Solid ("color", "opacity") OR Gradient ("gradient": { "type": "linear" | "radial", "angle": 135, "stops": [...] })
- Strokes: "strokeColor", "strokeOpacity", "strokeWidth", "strokeStyle" ("solid" | "dashed" | "dotted"), "strokePosition" ("inside" | "center" | "outside"), or "strokeGradient"
- Corner Radius: uniform "cornerRadius" (e.g. 8, 12, 16, 999 for pills) OR per-corner ("cornerRadiusTopLeft", "cornerRadiusTopRight", "cornerRadiusBottomRight", "cornerRadiusBottomLeft")
- Layer Blend & Transform: "opacity" (0.05-1), "rotation" (degrees), "blendMode" ("normal" | "multiply" | "screen" | "overlay" | "darken" | "lighten" | "soft-light")
- Typography ("kind": "text"): "fontFamily" ("Inter", "Plus Jakarta Sans", "Poppins", "DM Sans", "Space Grotesk", "Montserrat", "Playfair Display", "JetBrains Mono", etc.), "fontSize", "fontWeight" (300-800), "lineHeight", "letterSpacing", "textCase" ("none" | "uppercase" | "lowercase" | "title"), "textAlign" ("start" | "middle" | "end"), "textVerticalAlign" ("top" | "middle" | "bottom"), "color" (or "fillGradient" for gradient text!)
- Pure SVG Icons ("kind": "svg"): clean self-contained <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">...</svg> with explicit hex colors (never use currentColor!).

FIGMA DESIGN, ALIGNMENT & COLOR ETIQUETTE (MANDATORY):
1. COORDINATES & CONTAINMENT: All (x, y) are relative to frame top-left (0, 0). Every element MUST fit inside 0 <= x, x+w <= ${Math.round(frameW)} and 0 <= y, y+h <= ${Math.round(frameH)}.
2. 8px GRID & EDGE ALIGNMENT:
   - Outer page margin: ${margin}px on left/right (content width = ${Math.round(frameW - margin * 2)}px).
   - Follow an 8px spacing grid (4px tight icon gaps, 8–12px form spacing, 16–24px card padding, 24–32px section gaps).
   - Multi-column cards/buttons MUST share exact row y, equal height h, and equal calculated width: colW = (contentW - (cols - 1) * gap) / cols.
   - Button label centering: place text at x = btnX, w = btnW, textAlign = "middle", textVerticalAlign = "middle", y = btnY + Math.round((btnH - fontSize * 1.35) / 2).
   - Icon + text row alignment: place icon (18–20px) at iconY = rowY + Math.round((rowH - iconH) / 2) and label at x = iconX + iconW + 8.
3. COLOR & CONTRAST HIERARCHY (60-30-10):
   - 60% clean canvas/surface (#FFFFFF / #F8FAFC in light mode, or #09090B / #0F172A in dark mode).
   - 30% elevated cards/inputs (#F1F5F9 / #FFFFFF with subtle 1px #E2E8F0 border in light; #18181B with 1px #27272A in dark).
   - 10% brand accent / vibrant linear or radial gradient for primary CTAs, hero highlights, and active states.
   - Always ensure high text contrast (>= 4.5:1): dark text (#0F172A) on light surfaces, light text (#F8FAFC) on dark surfaces, #FFFFFF on solid/gradient accent buttons.
4. TYPOGRAPHY & LAYER HIERARCHY:
   - Order elements strictly back-to-front (containers/cards first, then inputs/buttons, then text & SVG icons on top).
   - Semantic Figma layer names (e.g., "Header / Nav Bar", "Hero / CTA Button", "Card 1 / Title").
   - Realistic copy (never "Lorem ipsum") and even if the prompt is short (e.g. "Hello"), generate a polished UI screen.
5. PRO UI BLUEPRINTS (CRAFT AT THIS LEVEL OF DETAIL):
   - Buttons: height 44–48px, cornerRadius 10–12px (or 999 pill), primary gradient fill or solid brand fill, centered label ("textAlign":"middle", "textVerticalAlign":"middle", "fontWeight":600), optional 18×18 SVG icon.
   - Inputs: height 44–48px, cornerRadius 10px, subtle fill #F8FAFC + 1px #E2E8F0 stroke (or dark #18181B + #27272A stroke), label 12–13px placed 6px above input, placeholder text 14px muted #94A3B8 at x + 14 (or x + 40 if 18×18 leading SVG icon at x + 14).
   - Cards: 16–24px padding, 12–16px cornerRadius, 1px crisp border, optional top-right pill badge or icon badge (40×40 tinted circle/rounded-rect + 20×20 SVG icon).
   - Decorative ambient polish: subtle radial-gradient glow ellipse (opacity 0.25–0.4) or crisp divider lines (kind: "line").

OUTPUT FORMAT:
Return ONLY valid JSON matching this exact TypeScript shape (no markdown fences, no commentary):
{
  "frameName": "Short Frame Title",
  "frameBackground": { "color": "#FFFFFF", "opacity": 100, "gradient": { "type": "linear", "angle": 135, "stops": [...] } },
  "elements": [
    {
      "kind": "rect" | "ellipse" | "triangle" | "diamond" | "star" | "hexagon" | "arrow-right" | "line" | "arrow" | "text" | "svg",
      "name": "Semantic Layer Name",
      "x": number,
      "y": number,
      "w": number,
      "h": number,
      "fillColor": "#RRGGBB",
      "fillOpacity": 100,
      "fillGradient": { "type": "linear", "angle": 135, "stops": [{ "position": 0, "color": "#4F46E5", "opacity": 100 }, { "position": 100, "color": "#7C3AED", "opacity": 100 }] },
      "strokeColor": "#RRGGBB",
      "strokeWidth": 1,
      "cornerRadius": 12,
      "opacity": 1,
      "text": "string (required if kind === 'text')",
      "fontFamily": "Inter",
      "fontSize": 14,
      "fontWeight": 500,
      "textAlign": "start" | "middle" | "end",
      "color": "#RRGGBB (text color if kind === 'text')",
    "svg": "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'>...</svg> (required if kind === 'svg')"
    }
  ]
}

GOLD REFERENCE EXAMPLE (FOLLOW THIS EXACT PRECISION & VISUAL QUALITY):
{
  "frameName": "Welcome Card",
  "frameBackground": { "color": "#0F172A", "opacity": 100 },
  "elements": [
    { "kind": "ellipse", "name": "Ambient Glow", "x": 80, "y": -40, "w": 240, "h": 240, "opacity": 0.3, "fillGradient": { "type": "radial", "angle": 0, "stops": [{ "position": 0, "color": "#7C3AED", "opacity": 100 }, { "position": 100, "color": "#0F172A", "opacity": 0 }] } },
    { "kind": "rect", "name": "Card / Surface", "x": 24, "y": 48, "w": 342, "h": 224, "fillColor": "#1E293B", "strokeColor": "#334155", "strokeWidth": 1, "cornerRadius": 16 },
    { "kind": "rect", "name": "Icon / Badge", "x": 44, "y": 68, "w": 40, "h": 40, "fillGradient": { "type": "linear", "angle": 135, "stops": [{ "position": 0, "color": "#4F46E5", "opacity": 100 }, { "position": 100, "color": "#7C3AED", "opacity": 100 }] }, "cornerRadius": 10 },
    { "kind": "svg", "name": "Icon / Sparkle", "x": 54, "y": 78, "w": 20, "h": 20, "svg": "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='#FFFFFF' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><path d='M12 3l1.75 5.25L19 10l-5.25 1.75L12 17l-1.75-5.25L5 10l5.25-1.75L12 3z'/></svg>" },
    { "kind": "text", "name": "Card / Title", "x": 44, "y": 124, "w": 302, "h": 28, "text": "Design Smarter in KarMa", "fontFamily": "Plus Jakarta Sans", "fontSize": 20, "fontWeight": 700, "letterSpacing": -0.4, "color": "#F8FAFC" },
    { "kind": "text", "name": "Card / Subtitle", "x": 44, "y": 156, "w": 302, "h": 38, "text": "Generate responsive screens, icons, and tokens in seconds.", "fontFamily": "Inter", "fontSize": 13, "fontWeight": 400, "color": "#94A3B8" },
    { "kind": "rect", "name": "CTA / Primary Button", "x": 44, "y": 208, "w": 302, "h": 44, "fillGradient": { "type": "linear", "angle": 90, "stops": [{ "position": 0, "color": "#4F46E5", "opacity": 100 }, { "position": 100, "color": "#7C3AED", "opacity": 100 }] }, "cornerRadius": 10 },
    { "kind": "text", "name": "CTA / Label", "x": 44, "y": 221, "w": 302, "h": 20, "text": "Get Started", "fontFamily": "Inter", "fontSize": 14, "fontWeight": 600, "textAlign": "middle", "textVerticalAlign": "middle", "color": "#FFFFFF" }
  ]
}`
}

function parseDesignJson(rawText: string): AiUiDesignResponse {
  let cleaned = rawText.trim()
  if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim()
  }
  const firstBrace = cleaned.indexOf('{')
  const lastBrace = cleaned.lastIndexOf('}')
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    cleaned = cleaned.slice(firstBrace, lastBrace + 1)
  }

  const parsed = JSON.parse(cleaned) as Partial<AiUiDesignResponse>
  if (!parsed || !Array.isArray(parsed.elements)) {
    throw new Error('Gemini returned an unexpected format (missing elements array).')
  }
  return {
    frameName: typeof parsed.frameName === 'string' ? parsed.frameName : undefined,
    frameBackground: parsed.frameBackground,
    elements: parsed.elements,
  }
}

export async function generateFrameUiWithGemini(opts: {
  prompt: string
  frame: TLFrameShape
  editor: Editor
  mode: 'replace' | 'add'
  apiKey?: string
  model?: GeminiModelId
  signal?: AbortSignal
}): Promise<AiUiDesignResponse> {
  const apiKey = (opts.apiKey ?? getGeminiApiKey()).trim()
  if (!apiKey) {
    throw new Error('Missing VITE_GEMINI_API_KEY in .env file.')
  }

  const model = opts.model ?? getGeminiModel()
  const frameW = Math.max(100, opts.frame.props.w)
  const frameH = Math.max(100, opts.frame.props.h)
  const pageDesignHints = extractPageDesignTokens(opts.editor)
  const systemPrompt = buildSystemPrompt(frameW, frameH, opts.mode, pageDesignHints)
  const existingSummary =
    opts.mode === 'add' ? `\n\nEXISTING ELEMENTS IN FRAME:\n${summarizeExistingChildren(opts.editor, opts.frame)}` : ''

  const userMessage = `FRAME SIZE: ${Math.round(frameW)}px × ${Math.round(frameH)}px\nUSER REQUEST: ${opts.prompt.trim()}${existingSummary}`
  const hasExistingChildren = opts.editor.getSortedChildIdsForParent(opts.frame.id).length > 0
  const snapshotBase64 =
    opts.mode === 'add' || hasExistingChildren
      ? await captureCanvasSnapshotBase64(opts.editor, [opts.frame.id])
      : null

  const userParts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [
    { text: userMessage },
  ]
  if (snapshotBase64) {
    userParts.push({ inlineData: { mimeType: 'image/png', data: snapshotBase64 } })
  }

  const textPart = await callGeminiGenerateContent({
    apiKey,
    model,
    signal: opts.signal,
    body: {
      systemInstruction: {
        parts: [{ text: systemPrompt }],
      },
      contents: [
        {
          role: 'user',
          parts: userParts,
        },
      ],
      generationConfig: {
        temperature: 1.0,
        maxOutputTokens: 1000000000000,
        responseMimeType: 'application/json',
      },
    },
  })

  return parseDesignJson(textPart)
}

export function applyAiDesignToFrame(
  editor: Editor,
  frameId: TLShapeId,
  design: AiUiDesignResponse,
  mode: 'replace' | 'add'
): number {
  const frame = editor.getShape<TLFrameShape>(frameId)
  if (!frame || frame.type !== 'frame') return 0

  const { assetsToCreate, shapesToCreate, createdIds } = buildShapesFromAiElements(
    design.elements,
    frameId,
    frame.props.w,
    frame.props.h
  )

  editor.markHistoryStoppingPoint('ai-generate-ui')
  editor.run(() => {
    if (mode === 'replace') {
      const existingChildren = editor.getSortedChildIdsForParent(frameId)
      if (existingChildren.length > 0) {
        editor.deleteShapes(existingChildren)
      }
    }

    const bgGrad = normalizeGradientInput(design.frameBackground?.gradient)
    if (bgGrad || design.frameBackground?.color) {
      const bgOpacity = clampNum(design.frameBackground?.opacity, 0, 100, 100)
      const bgHex = normalizeHexColor(design.frameBackground?.color, bgGrad?.stops[0]?.color ?? '#FFFFFF')
      const currentMeta = (frame.meta ?? {}) as Record<string, unknown>
      const currentFiguma = (currentMeta.figuma as Record<string, unknown> | undefined) ?? {}
      editor.updateShape({
        id: frameId,
        type: 'frame',
        props: {
          ...(design.frameName ? { name: design.frameName } : {}),
        },
        meta: {
          ...currentMeta,
          ...(design.frameName ? { figumaName: design.frameName } : {}),
          figuma: {
            ...currentFiguma,
            fillType: bgGrad ? 'gradient' : 'solid',
            fillColor: bgHex,
            fillOpacity: bgOpacity,
            fillVisible: true,
            ...(bgGrad ? { fillGradient: bgGrad } : {}),
            fills: [
              bgGrad
                ? buildGradientFillLayer(bgGrad, bgOpacity)
                : buildSolidFillLayer(bgHex, bgOpacity),
            ],
          } as unknown as JsonObject,
        },
      })
    } else if (design.frameName) {
      editor.updateShape({
        id: frameId,
        type: 'frame',
        props: { name: design.frameName },
      })
    }

    if (assetsToCreate.length > 0) {
      editor.createAssets(assetsToCreate)
    }
    if (shapesToCreate.length > 0) {
      editor.createShapes(shapesToCreate)
    }
    editor.setSelectedShapes([frameId])
    editor.setCurrentTool('select')
  })

  return createdIds.length
}


const STORAGE_KEY_CHATS = 'figuma_ai_chats_v1'

export interface AiChatImageAttachment {
  mimeType: string
  data: string
  name?: string
}

export interface AiChatMessage {
  id: string
  role: 'user' | 'assistant'
  text: string
  timestamp: number
  appliedCount?: number
  images?: AiChatImageAttachment[]
}

export interface AiChatSession {
  id: string
  title: string
  createdAt: number
  updatedAt: number
  messages: AiChatMessage[]
}

export function createNewChatSession(title = 'New Chat'): AiChatSession {
  const now = Date.now()
  return {
    id: `chat-${now}-${Math.random().toString(36).slice(2, 7)}`,
    title,
    createdAt: now,
    updatedAt: now,
    messages: [],
  }
}

export function loadChatSessions(): AiChatSession[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY_CHATS)
    if (!raw) return [createNewChatSession()]
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed) || parsed.length === 0) {
      return [createNewChatSession()]
    }
    const valid = parsed.filter(
      (item): item is AiChatSession =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof (item as AiChatSession).id === 'string' &&
        typeof (item as AiChatSession).title === 'string' &&
        Array.isArray((item as AiChatSession).messages)
    )
    return valid.length > 0 ? valid : [createNewChatSession()]
  } catch {
    return [createNewChatSession()]
  }
}

export function saveChatSessions(sessions: AiChatSession[]): void {
  try {
    // Strip base64 image payloads before persisting to localStorage to avoid quota limits.
    const sanitized = sessions.slice(0, 30).map((session) => ({
      ...session,
      messages: session.messages.map(({ images: _images, ...rest }) => rest),
    }))
    window.localStorage.setItem(STORAGE_KEY_CHATS, JSON.stringify(sanitized))
  } catch {
  }
}

const STORAGE_KEY_ACTIVE_CHAT = 'figuma_ai_active_chat_v1'

export function getActiveChatId(sessions: AiChatSession[]): string {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY_ACTIVE_CHAT)
    if (stored && sessions.some((s) => s.id === stored)) {
      return stored
    }
  } catch {
  }
  return sessions[0]?.id ?? ''
}

export function setActiveChatId(chatId: string): void {
  try {
    window.localStorage.setItem(STORAGE_KEY_ACTIVE_CHAT, chatId)
  } catch {
  }
}

export function appendFrameAiInteractionToChat(opts: {
  frameName: string
  frameW: number
  frameH: number
  prompt: string
  replyText: string
  appliedCount: number
}): void {
  const sessions = loadChatSessions()
  const activeId = getActiveChatId(sessions)
  const target = sessions.find((s) => s.id === activeId) ?? sessions[0]
  if (!target) return

  const now = Date.now()
  const userMsg: AiChatMessage = {
    id: `msg-${now}-fu`,
    role: 'user',
    text: `[Frame: ${opts.frameName} (${opts.frameW}×${opts.frameH})]\n${opts.prompt.trim()}`,
    timestamp: now,
  }
  const assistantMsg: AiChatMessage = {
    id: `msg-${now + 1}-fa`,
    role: 'assistant',
    text: opts.replyText,
    timestamp: now + 1,
    appliedCount: opts.appliedCount,
  }

  const nextTitle =
    target.messages.length === 0
      ? opts.prompt.trim().slice(0, 28) + (opts.prompt.trim().length > 28 ? '…' : '')
      : target.title

  const updatedSessions = sessions.map((s) =>
    s.id === target.id
      ? {
        ...s,
        title: nextTitle,
        updatedAt: now + 1,
        messages: [...s.messages, userMsg, assistantMsg],
      }
      : s
  )
  saveChatSessions(updatedSessions)
  setActiveChatId(target.id)
  window.dispatchEvent(new CustomEvent('figuma:ai-chats-updated'))
}

function getTopLevelFramesAndBounds(editor: Editor) {
  const pageId = editor.getCurrentPageId()
  const topLevel = editor
    .getCurrentPageShapesSorted()
    .filter((s) => s.parentId === pageId)
  return topLevel
    .map((shape) => ({
      shape,
      bounds: editor.getShapePageBounds(shape.id),
    }))
    .filter((entry): entry is { shape: typeof entry.shape; bounds: NonNullable<typeof entry.bounds> } =>
      Boolean(entry.bounds)
    )
}

function findNonOverlappingPosition(
  boxes: Array<{ minX: number; minY: number; maxX: number; maxY: number }>,
  startX: number,
  startY: number,
  w: number,
  h: number,
  minRowX: number,
  gap = 80
): { x: number; y: number } {
  let x = Math.round(startX)
  let y = Math.round(startY)
  const margin = 16

  for (let attempt = 0; attempt < 60; attempt++) {
    const blocker = boxes.find(
      (b) =>
        x < b.maxX + margin &&
        x + w + margin > b.minX &&
        y < b.maxY + margin &&
        y + h + margin > b.minY
    )
    if (!blocker) break

    const nextX = Math.round(blocker.maxX + gap)
    if (nextX + w - minRowX > 6200) {
      x = Math.round(minRowX)
      y = Math.round(blocker.maxY + gap)
    } else {
      x = nextX
    }
  }

  return { x, y }
}

function computeNextScreenPlacement(
  editor: Editor,
  w: number,
  h: number
): { x: number; y: number; hasExisting: boolean } {
  const items = getTopLevelFramesAndBounds(editor)
  if (items.length === 0) {
    const center = editor.getViewportPageBounds().center
    return {
      x: Math.round(center.x - w / 2),
      y: Math.round(center.y - h / 2),
      hasExisting: false,
    }
  }

  let minRowX = Infinity
  let rightmost = items[0]
  let maxBottom = -Infinity
  const boxes: Array<{ minX: number; minY: number; maxX: number; maxY: number }> = []
  for (const item of items) {
    boxes.push(item.bounds)
    minRowX = Math.min(minRowX, item.bounds.minX)
    maxBottom = Math.max(maxBottom, item.bounds.maxY)
    if (item.bounds.maxX > rightmost.bounds.maxX) {
      rightmost = item
    }
  }

  const gap = 80
  const candidateX = Math.round(rightmost.bounds.maxX + gap)
  const rowSpan = candidateX + w - minRowX
  const startX = rowSpan > 6200 ? Math.round(minRowX) : candidateX
  const startY = rowSpan > 6200 ? Math.round(maxBottom + 120) : Math.round(rightmost.bounds.minY)
  const free = findNonOverlappingPosition(boxes, startX, startY, w, h, minRowX, gap)

  return {
    x: free.x,
    y: free.y,
    hasExisting: true,
  }
}

function extractPageDesignTokens(editor: Editor): string {
  const shapes = editor.getCurrentPageShapes()
  if (shapes.length === 0) return ''

  const colorCounts = new Map<string, number>()
  const fontCounts = new Map<string, number>()
  const radiusCounts = new Map<number, number>()

  for (const shape of shapes.slice(0, 120)) {
    const fm = getFigumaMeta(shape)
    if (!fm) continue
    if (fm.fillVisible !== false && fm.fillColor) {
      const hex = fm.fillColor.toUpperCase()
      colorCounts.set(hex, (colorCounts.get(hex) ?? 0) + 1)
    }
    if (fm.fillGradient?.stops) {
      for (const stop of fm.fillGradient.stops) {
        const hex = stop.color.toUpperCase()
        colorCounts.set(hex, (colorCounts.get(hex) ?? 0) + 1)
      }
    }
    if (fm.fontFamily) {
      fontCounts.set(fm.fontFamily, (fontCounts.get(fm.fontFamily) ?? 0) + 1)
    }
    if (typeof fm.cornerRadius === 'number' && fm.cornerRadius > 0) {
      const r = Math.round(fm.cornerRadius)
      radiusCounts.set(r, (radiusCounts.get(r) ?? 0) + 1)
    }
  }

  const topColors = [...colorCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([c]) => c)
  const topFonts = [...fontCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([f]) => f)
  const topRadii = [...radiusCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([r]) => `${r}px`)

  const parts: string[] = []
  if (topColors.length > 0) parts.push(`Palette: ${topColors.join(', ')}`)
  if (topFonts.length > 0) parts.push(`Fonts: ${topFonts.join(', ')}`)
  if (topRadii.length > 0) parts.push(`Corner Radii: ${topRadii.join(', ')}`)
  return parts.join(' | ')
}

export function summarizeCanvasContext(editor: Editor): string {
  const page = editor.getCurrentPage()
  const pageMeta = (page.meta as Record<string, unknown> | undefined)?.figumaBackground as
    | { color?: string }
    | undefined
  const pageBg = pageMeta?.color ?? '#F5F5F5'
  const allShapes = editor.getCurrentPageShapes()
  const selected = editor.getSelectedShapes()

  const lines: string[] = [
    `ACTIVE PAGE: "${page.name}" (id="${page.id}", bg: ${pageBg}, ${allShapes.length} shapes total)`,
  ]

  const allPages = editor.getPages()
  if (allPages.length > 1) {
    lines.push(
      `ALL PAGES: ${allPages
        .map((p) => `"${p.name}" (id="${p.id}"${p.id === page.id ? ', ACTIVE' : ''})`)
        .join(', ')}`
    )
  }

  const pageComments = commentsStore
    .getSnapshot()
    .comments.filter((c) => c.pageId === page.id && !c.resolved)
  if (pageComments.length > 0) {
    lines.push(
      `OPEN COMMENTS ON PAGE: ${pageComments
        .slice(0, 8)
        .map((c) => `"${c.replies[0]?.text?.slice(0, 40) ?? ''}"${c.targetShapeId ? ` (on ${c.targetShapeId})` : ''}`)
        .join(' | ')}`
    )
  }

  const tokens = extractPageDesignTokens(editor)
  if (tokens) {
    lines.push(`DESIGN TOKENS IN USE: ${tokens}`)
  }

  const pageId = editor.getCurrentPageId()
  const topLevel = editor
    .getCurrentPageShapesSorted()
    .filter((s) => s.parentId === pageId)
  const topFrames = topLevel.filter((s): s is TLFrameShape => s.type === 'frame')
  const topStandalone = topLevel.filter((s) => s.type !== 'frame')

  if (topFrames.length > 0) {
    lines.push('EXISTING SCREENS / FRAMES ON PAGE:')
    for (const frame of topFrames.slice(0, 30)) {
      const b = editor.getShapePageBounds(frame.id)
      const fm = getFigumaMeta(frame)
      const bg = fm?.fillGradient
        ? `${fm.fillGradient.type}-gradient(${fm.fillGradient.stops.map((st) => st.color).join('->')})`
        : fm?.fillColor ?? '#FFFFFF'
      const childIds = editor.getSortedChildIdsForParent(frame.id)
      const pos = b
        ? `x:${Math.round(b.minX)}, y:${Math.round(b.minY)}, w:${Math.round(b.width)}, h:${Math.round(b.height)}`
        : `w:${Math.round(frame.props.w)}, h:${Math.round(frame.props.h)}`
      lines.push(`- Frame id="${frame.id}" name="${frame.props.name || 'Frame'}" (${pos}, bg:${bg}, ${childIds.length} layers)`)
      let lowestBottom = 24
      for (const cid of childIds.slice(0, 40)) {
        const child = editor.getShape(cid)
        if (!child) continue
        const cb = editor.getShapePageBounds(cid)
        if (cb && b) {
          lowestBottom = Math.max(lowestBottom, Math.round(cb.maxY - b.minY))
        }
        lines.push(`    · ${describeShapeCompact(editor, child, b)}`)
        if (child.type === 'group') {
          const grandIds = editor.getSortedChildIdsForParent(child.id)
          for (const gid of grandIds.slice(0, 12)) {
            const gChild = editor.getShape(gid)
            if (gChild) {
              lines.push(`        ◦ ${describeShapeCompact(editor, gChild, b)}`)
            }
          }
        }
      }
      if (childIds.length > 40) {
        lines.push(`    · ...+${childIds.length - 40} more layers`)
      }
      if (childIds.length > 0) {
        lines.push(`    · nextAppendY inside this frame: y=${lowestBottom + 16}`)
      }
    }
    if (topFrames.length > 30) {
      lines.push(`- ...+${topFrames.length - 30} more frames`)
    }
  }

  if (topStandalone.length > 0) {
    lines.push('STANDALONE TOP-LEVEL SHAPES / CONTAINERS ON PAGE:')
    for (const item of topStandalone.slice(0, 40)) {
      lines.push(`- ${describeShapeCompact(editor, item, null)}`)
    }
    if (topStandalone.length > 40) {
      lines.push(`- ...+${topStandalone.length - 40} more top-level shapes`)
    }
  }

  if (topLevel.length > 0) {
    const nextPos = computeNextScreenPlacement(editor, 390, 844)
    lines.push(
      `RECOMMENDED NEXT SCREEN/COMPONENT POSITION (80px right of rightmost item, top-aligned): x=${nextPos.x}, y=${nextPos.y}`
    )
  } else {
    const center = editor.getViewportPageBounds().center
    lines.push(`PAGE IS EMPTY. Viewport center: x=${Math.round(center.x)}, y=${Math.round(center.y)}.`)
  }

  if (selected.length === 0) {
    lines.push('CURRENT SELECTION: None.')
  } else {
    lines.push('CURRENT SELECTION:')
    for (const s of selected.slice(0, 10)) {
      const b = editor.getShapePageBounds(s.id)
      lines.push(`- ${describeShapeCompact(editor, s, null)}`)
      if (s.type === 'frame' || s.type === 'group') {
        const childIds = editor.getSortedChildIdsForParent(s.id)
        let lowest = 20
        for (const cid of childIds) {
          const cb = editor.getShapePageBounds(cid)
          if (cb && b) lowest = Math.max(lowest, Math.round(cb.maxY - b.minY))
        }
        lines.push(`    -> Selected container inner safe padding: 20-24px, nextAppendY: ${lowest + 16}`)
      } else if (s.type === 'geo' && b && b.width >= 100 && b.height >= 60) {
        lines.push(`    -> Selected card/container bounds: w:${Math.round(b.width)}, h:${Math.round(b.height)}. To add elements inside this card, pass targetContainerId="${s.id}" with (x, y) relative to (0, 0) of this card!`)
      }
    }
  }

  return lines.join('\n')
}

export type AiChatAction =
  | {
    type: 'create_frame'
    name?: string
    x?: number
    y?: number
    w?: number
    h?: number
    fillColor?: string
    fillGradient?: AiGradientInput
    cornerRadius?: number
  }
  | {
    type: 'create_elements'
    targetFrameId?: string
    targetContainerId?: string
    replaceExisting?: boolean
    placement?: 'auto' | 'viewport_center' | 'next_to_existing'
    elements: AiUiElement[]
  }
  | {
    type: 'arrange_container'
    containerId?: string
    direction: 'vertical' | 'horizontal'
    padding?: number
    gap?: number
    align?: 'start' | 'center' | 'end'
    hugContent?: boolean
  }
  | {
    type: 'update_selected'
    targetIds?: string[]
    name?: string
    fillColor?: string
    fillOpacity?: number
    fillGradient?: AiGradientInput
    fills?: AiFillLayerInput[]
    strokeColor?: string
    strokeOpacity?: number
    strokeWidth?: number
    strokeStyle?: FigumaStrokeStyle
    strokePosition?: FigumaStrokePosition
    strokeGradient?: AiGradientInput
    cornerRadius?: number
    cornerRadiusTopLeft?: number
    cornerRadiusTopRight?: number
    cornerRadiusBottomRight?: number
    cornerRadiusBottomLeft?: number
    blendMode?: FigumaBlendMode
    scaleX?: number
    scaleY?: number
    isLocked?: boolean
    hidden?: boolean
    x?: number
    y?: number
    w?: number
    h?: number
    rotation?: number
    opacity?: number
    text?: string
    fontFamily?: string
    fontSize?: number
    fontWeight?: number
    lineHeight?: number
    letterSpacing?: number
    textCase?: FigumaTextCase
    textVerticalAlign?: FigumaTextVerticalAlign
    color?: string
  }
  | {
    type: 'align_selected'
    operation:
    | AlignOperation
    | 'center-h'
    | 'center-v'
    | 'distribute-horizontal'
    | 'distribute-vertical'
    | 'distribute-h'
    | 'distribute-v'
  }
  | {
    type: 'reorder_selected'
    order: 'front' | 'back'
  }
  | {
    type: 'select_shapes'
    shapeIds: string[]
  }
  | {
    type: 'zoom_to'
    shapeIds?: string[]
  }
  | {
    type: 'group_selected'
  }
  | {
    type: 'ungroup_selected'
  }
  | {
    type: 'duplicate_selected'
  }
  | {
    type: 'delete_selected'
    shapeIds?: string[]
  }
  | {
    type: 'set_page_background'
    color: string
    opacity?: number
  }
  | {
    type: 'create_page'
    name: string
    switchTo?: boolean
  }
  | {
    type: 'switch_page'
    pageId?: string
    pageName?: string
  }
  | {
    type: 'rename_page'
    pageId?: string
    name: string
  }
  | {
    type: 'add_comment'
    targetShapeId?: string
    text: string
    relX?: number
    relY?: number
  }

interface AiChatAgentResponse {
  reply: string
  actions?: AiChatAction[]
}

function mapGeoKind(kind: AiUiElement['kind']): TLGeoShape['props']['geo'] {
  switch (kind) {
    case 'ellipse':
      return 'ellipse'
    case 'triangle':
      return 'triangle'
    case 'diamond':
      return 'diamond'
    case 'star':
      return 'star'
    case 'hexagon':
      return 'hexagon'
    case 'arrow-right':
      return 'arrow-right'
    default:
      return 'rectangle'
  }
}

function snap4(v: number): number {
  return Math.round(v / 4) * 4
}

function sanitizeAiElements(
  elements: AiUiElement[],
  maxW: number,
  maxH: number,
  clampToContainer: boolean,
  allowVerticalGrow = false
): AiUiElement[] {
  const cleaned: AiUiElement[] = []
  const rectButtons: Array<{ x: number; y: number; w: number; h: number }> = []
  const verticalLimit = allowVerticalGrow ? 4096 : maxH

  for (const rawEl of elements) {
    if (!rawEl || typeof rawEl !== 'object') continue
    const kind = rawEl.kind
    let x = clampNum(rawEl.x, -maxW, maxW * 2, 0)
    let y = clampNum(rawEl.y, -maxH, Math.max(maxH * 2, verticalLimit), 0)
    let w = clampNum(rawEl.w, 1, maxW * 2, 160)
    let h = clampNum(rawEl.h, 1, Math.max(maxH * 2, verticalLimit), 40)

    if (kind !== 'line' && kind !== 'arrow') {
      if (w >= 12) w = snap4(w)
      if (h >= 12) h = snap4(h)
      x = snap4(x)
      y = snap4(y)
    }

    if (kind === 'text') {
      const fontSize = clampNum(rawEl.fontSize, 8, 160, 14)
      h = Math.max(h, Math.ceil(fontSize * 1.35))
    }

    if (clampToContainer && kind !== 'ellipse' && kind !== 'line' && kind !== 'arrow') {
      x = Math.max(0, Math.min(maxW - 8, x))
      if (x + w > maxW) w = Math.max(8, maxW - x)
      if (!allowVerticalGrow) {
        y = Math.max(0, Math.min(maxH - 8, y))
        if (y + h > maxH) h = Math.max(8, maxH - y)
      } else {
        y = Math.max(0, y)
      }
    }

    const nextEl: AiUiElement = { ...rawEl, x, y, w, h }

    if (kind === 'rect' && h >= 32 && h <= 64 && w >= 60) {
      rectButtons.push({ x, y, w, h })
    }

    if (kind === 'text' && rawEl.textAlign === 'middle') {
      const fontSize = clampNum(rawEl.fontSize, 8, 160, 14)
      const cx = x + w / 2
      const cy = y + h / 2
      const hostBtn = rectButtons.find(
        (b) => cx >= b.x && cx <= b.x + b.w && cy >= b.y && cy <= b.y + b.h
      )
      if (hostBtn) {
        nextEl.x = hostBtn.x + 8
        nextEl.w = Math.max(20, hostBtn.w - 16)
        nextEl.h = Math.max(Math.ceil(fontSize * 1.35), Math.min(hostBtn.h, h))
        nextEl.y = Math.round(hostBtn.y + (hostBtn.h - fontSize * 1.35) / 2)
      }
    }

    cleaned.push(nextEl)
  }

  return cleaned
}

function buildShapesFromAiElements(
  elements: AiUiElement[],
  parentId: TLParentId,
  maxW: number,
  maxH: number,
  offsetX = 0,
  offsetY = 0,
  clampToContainer = true,
  allowVerticalGrow = false
): {
  assetsToCreate: TLAsset[]
  shapesToCreate: TLShapePartial[]
  createdIds: TLShapeId[]
  maxBottom: number
} {
  const normalizedElements = sanitizeAiElements(
    elements,
    maxW,
    maxH,
    clampToContainer,
    allowVerticalGrow
  )
  const assetsToCreate: TLAsset[] = []
  const shapesToCreate: TLShapePartial[] = []
  const createdIds: TLShapeId[] = []
  let maxBottom = 0

  for (const rawEl of normalizedElements) {
    if (!rawEl || typeof rawEl !== 'object') continue
    const kind = rawEl.kind
    const x = clampNum(rawEl.x, -maxW, maxW * 2, 0) + offsetX
    const y = clampNum(rawEl.y, -maxH, allowVerticalGrow ? 4096 : maxH * 2, 0) + offsetY
    const w = clampNum(rawEl.w, 1, maxW * 2, 160)
    const h = clampNum(rawEl.h, 1, allowVerticalGrow ? 4096 : maxH * 2, 80)
    maxBottom = Math.max(maxBottom, y - offsetY + h)
    const opacity = clampNum(rawEl.opacity, 0.05, 1, 1)
    const rotation =
      rawEl.rotation !== undefined ? (clampNum(rawEl.rotation, -360, 360, 0) * Math.PI) / 180 : 0
    const name = typeof rawEl.name === 'string' && rawEl.name.trim() ? rawEl.name.trim() : 'AI Element'

    if (kind === 'line' || kind === 'arrow') {
      const strokeColor = normalizeHexColor(rawEl.strokeColor ?? rawEl.fillColor, '#94A3B8')
      const strokeOpacity = clampNum(rawEl.strokeOpacity, 0, 100, 100)
      const strokeWidth = clampNum(rawEl.strokeWidth, 1, 24, 2)
      const dx =
        typeof rawEl.endX === 'number' && Number.isFinite(rawEl.endX)
          ? rawEl.endX - rawEl.x
          : w
      const dy =
        typeof rawEl.endY === 'number' && Number.isFinite(rawEl.endY)
          ? rawEl.endY - rawEl.y
          : kind === 'line' && h <= 4
            ? 0
            : h
      const figumaStyle: FigumaStyleMeta = {
        strokeType: 'solid',
        strokeColor,
        strokeOpacity,
        strokeWidth,
        strokeVisible: true,
        strokeStyle: rawEl.strokeStyle ?? 'solid',
        ...(rawEl.blendMode ? { blendMode: rawEl.blendMode } : {}),
      }
      const shapeId = createShapeId()
      createdIds.push(shapeId)
      if (kind === 'arrow') {
        shapesToCreate.push({
          id: shapeId,
          type: 'arrow',
          parentId,
          x,
          y,
          opacity,
          props: {
            start: { x: 0, y: 0 },
            end: { x: dx, y: dy },
          },
          meta: {
            figumaName: name,
            figuma: figumaStyle as unknown as JsonObject,
          },
        } as TLShapePartial<TLArrowShape>)
      } else {
        shapesToCreate.push({
          id: shapeId,
          type: 'line',
          parentId,
          x,
          y,
          opacity,
          props: {
            points: {
              a1: { id: 'a1', index: 'a1' as never, x: 0, y: 0 },
              a2: { id: 'a2', index: 'a2' as never, x: dx, y: dy },
            },
          },
          meta: {
            figumaName: name,
            figuma: figumaStyle as unknown as JsonObject,
          },
        } as TLShapePartial<TLLineShape>)
      }
      continue
    }

    if (kind === 'svg' && typeof rawEl.svg === 'string') {
      const validSvg = extractSvgFromText(rawEl.svg)
      if (!validSvg) continue
      const assetId: TLAssetId = AssetRecordType.createId()
      const dataUrl = `data:image/svg+xml;base64,${utf8ToBase64(validSvg)}`
      assetsToCreate.push({
        id: assetId,
        type: 'image',
        typeName: 'asset',
        props: {
          name,
          src: dataUrl,
          w,
          h,
          mimeType: 'image/svg+xml',
          isAnimated: false,
        },
        meta: {},
      })
      const shapeId = createShapeId()
      createdIds.push(shapeId)
      shapesToCreate.push({
        id: shapeId,
        type: 'image',
        parentId,
        x,
        y,
        rotation,
        opacity,
        props: { assetId, w, h },
        meta: {
          figumaName: name,
          ...(rawEl.blendMode ? { figuma: { blendMode: rawEl.blendMode } } : {}),
        },
      })
      continue
    }

    if (kind === 'text') {
      const text = typeof rawEl.text === 'string' ? rawEl.text : ''
      if (!text.trim()) continue
      const fontSize = clampNum(rawEl.fontSize, 8, 160, 14)
      const fontWeight = clampNum(rawEl.fontWeight, 100, 900, 400)
      const textGrad = normalizeGradientInput(rawEl.fillGradient)
      const textColor = normalizeHexColor(
        rawEl.color ?? rawEl.fillColor,
        textGrad?.stops[0]?.color ?? '#111827'
      )
      const textAlign =
        rawEl.textAlign === 'middle' || rawEl.textAlign === 'end' ? rawEl.textAlign : 'start'
      const textScale = Math.max(0.05, fontSize / 24)

      const figumaStyle: FigumaStyleMeta = {
        fillType: textGrad ? 'gradient' : 'solid',
        fillColor: textColor,
        fillOpacity: 100,
        fillVisible: true,
        ...(textGrad ? { fillGradient: textGrad } : {}),
        fills: [
          textGrad ? buildGradientFillLayer(textGrad, 100) : buildSolidFillLayer(textColor, 100),
        ],
        fontFamily: typeof rawEl.fontFamily === 'string' && rawEl.fontFamily.trim() ? rawEl.fontFamily.trim() : 'Inter',
        fontSize,
        fontWeight,
        ...(rawEl.lineHeight !== undefined ? { lineHeight: clampNum(rawEl.lineHeight, 0.8, 3, 1.4) } : {}),
        ...(rawEl.letterSpacing !== undefined ? { letterSpacing: clampNum(rawEl.letterSpacing, -5, 20, 0) } : {}),
        ...(rawEl.textCase ? { textCase: rawEl.textCase } : {}),
        ...(rawEl.textVerticalAlign ? { textVerticalAlign: rawEl.textVerticalAlign } : {}),
        ...(rawEl.blendMode ? { blendMode: rawEl.blendMode } : {}),
      }

      const shapeId = createShapeId()
      createdIds.push(shapeId)
      shapesToCreate.push({
        id: shapeId,
        type: 'text',
        parentId,
        x,
        y,
        rotation,
        opacity,
        props: {
          richText: toRichText(text),
          font: 'sans',
          size: 'm',
          scale: textScale,
          textAlign,
          autoSize: false,
          w: Math.max(8, w / textScale),
        },
        meta: {
          figumaName: name,
          figuma: figumaStyle as unknown as JsonObject,
        },
      } as TLShapePartial<TLTextShape>)
      continue
    }

    const resolvedFill = buildFillLayersFromInput(
      rawEl.fills,
      rawEl.fillColor,
      rawEl.fillOpacity,
      rawEl.fillGradient
    )

    const strokeGrad = normalizeGradientInput(rawEl.strokeGradient)
    const strokeWidth = clampNum(rawEl.strokeWidth, 0, 40, 0)
    const hasStroke =
      strokeWidth > 0 &&
      (Boolean(strokeGrad) || typeof rawEl.strokeColor === 'string')
    const strokeColor = normalizeHexColor(rawEl.strokeColor, strokeGrad?.stops[0]?.color ?? '#D1D5DB')
    const strokeOpacity = clampNum(rawEl.strokeOpacity, 0, 100, 100)
    const cornerRadius = clampNum(rawEl.cornerRadius, 0, Math.min(w, h) / 2, 0)

    const figumaStyle: FigumaStyleMeta = {
      fillType: resolvedFill.fillType,
      fillColor: resolvedFill.fillColor,
      fillOpacity: resolvedFill.fillOpacity,
      fillVisible: resolvedFill.hasFill,
      ...(resolvedFill.fillGradient ? { fillGradient: resolvedFill.fillGradient } : {}),
      fills: resolvedFill.fills,
      strokeType: strokeGrad ? 'gradient' : 'solid',
      strokeColor,
      strokeOpacity,
      strokeWidth: hasStroke ? strokeWidth : 0,
      strokeVisible: hasStroke,
      ...(strokeGrad ? { strokeGradient: strokeGrad } : {}),
      strokeStyle: rawEl.strokeStyle ?? 'solid',
      strokePosition: rawEl.strokePosition ?? 'inside',
      cornerRadius,
      ...(rawEl.cornerRadiusTopLeft !== undefined ? { cornerRadiusTopLeft: rawEl.cornerRadiusTopLeft } : {}),
      ...(rawEl.cornerRadiusTopRight !== undefined ? { cornerRadiusTopRight: rawEl.cornerRadiusTopRight } : {}),
      ...(rawEl.cornerRadiusBottomRight !== undefined ? { cornerRadiusBottomRight: rawEl.cornerRadiusBottomRight } : {}),
      ...(rawEl.cornerRadiusBottomLeft !== undefined ? { cornerRadiusBottomLeft: rawEl.cornerRadiusBottomLeft } : {}),
      ...(rawEl.blendMode ? { blendMode: rawEl.blendMode } : {}),
      ...(rawEl.scaleX !== undefined ? { scaleX: rawEl.scaleX < 0 ? -1 : 1 } : {}),
      ...(rawEl.scaleY !== undefined ? { scaleY: rawEl.scaleY < 0 ? -1 : 1 } : {}),
    }

    const shapeId = createShapeId()
    createdIds.push(shapeId)
    shapesToCreate.push({
      id: shapeId,
      type: 'geo',
      parentId,
      x,
      y,
      rotation,
      opacity,
      props: {
        geo: mapGeoKind(kind),
        w,
        h,
        fill: resolvedFill.hasFill ? 'solid' : 'none',
      },
      meta: {
        figumaName: name,
        figuma: figumaStyle as unknown as JsonObject,
      },
    } as TLShapePartial<TLGeoShape>)
  }

  return { assetsToCreate, shapesToCreate, createdIds, maxBottom }
}

export function executeChatActions(editor: Editor, actions: AiChatAction[]): number {
  if (!Array.isArray(actions) || actions.length === 0) return 0

  let totalApplied = 0
  let createdScreenId: TLShapeId | null = null
  const selected = editor.getSelectedShapes()
  let targetFrameId: TLShapeId | null =
    selected.length === 1 && selected[0].type === 'frame' ? selected[0].id : null

  editor.markHistoryStoppingPoint('ai-chat-action')
  editor.run(() => {
    for (const action of actions) {
      if (!action || typeof action !== 'object') continue

      if (action.type === 'create_frame') {
        const w = clampNum(action.w, 120, 4096, 1280)
        const h = clampNum(action.h, 120, 4096, 800)
        const fallbackPos = computeNextScreenPlacement(editor, w, h)
        const x =
          typeof action.x === 'number' && Number.isFinite(action.x)
            ? action.x
            : fallbackPos.x
        const y =
          typeof action.y === 'number' && Number.isFinite(action.y)
            ? action.y
            : fallbackPos.y
        const frameId = createShapeId()
        const frameName =
          typeof action.name === 'string' && action.name.trim() ? action.name.trim() : 'AI Frame'
        const bgGrad = normalizeGradientInput(action.fillGradient)
        const bgHex = normalizeHexColor(action.fillColor, bgGrad?.stops[0]?.color ?? '#FFFFFF')
        const cornerRadius = clampNum(action.cornerRadius, 0, 200, 0)

        const figumaStyle: FigumaStyleMeta = {
          fillType: bgGrad ? 'gradient' : 'solid',
          fillColor: bgHex,
          fillOpacity: 100,
          fillVisible: true,
          ...(bgGrad ? { fillGradient: bgGrad } : {}),
          fills: [
            bgGrad ? buildGradientFillLayer(bgGrad, 100) : buildSolidFillLayer(bgHex, 100),
          ],
          cornerRadius,
        }

        editor.createShape({
          id: frameId,
          type: 'frame',
          x,
          y,
          props: { w, h, name: frameName },
          meta: {
            figumaName: frameName,
            figuma: figumaStyle as unknown as JsonObject,
          },
        })
        editor.setSelectedShapes([frameId])
        targetFrameId = frameId
        createdScreenId = frameId
        totalApplied += 1
        continue
      }

      if (action.type === 'create_elements' && Array.isArray(action.elements)) {
        const explicitRaw =
          typeof action.targetContainerId === 'string' && action.targetContainerId.trim()
            ? action.targetContainerId.trim()
            : typeof action.targetFrameId === 'string' && action.targetFrameId.trim()
              ? action.targetFrameId.trim()
              : null

        let containerShape = explicitRaw ? editor.getShape(explicitRaw as TLShapeId) : null
        if (!containerShape && explicitRaw) {
          containerShape =
            editor
              .getCurrentPageShapes()
              .find((s) => {
                if (s.type === 'frame' && (s as TLFrameShape).props.name === explicitRaw) return true
                const m = s.meta as Record<string, unknown> | undefined
                return m?.figumaName === explicitRaw
              }) ?? null
        }
        if (!containerShape && !explicitRaw) {
          const explicitStandalone =
            (action.placement === 'auto' || action.placement === 'viewport_center') &&
            !createdScreenId
          const fallbackId = explicitStandalone
            ? null
            : (targetFrameId ??
              (selected.length === 1 &&
                (selected[0].type === 'frame' || selected[0].type === 'group' || selected[0].type === 'geo')
                ? selected[0].id
                : null))
          containerShape = fallbackId ? editor.getShape(fallbackId) : null
        }
        if (containerShape && containerShape.type === 'frame') {
          const existingChildren = editor.getSortedChildIdsForParent(containerShape.id)
          if (action.replaceExisting && existingChildren.length > 0) {
            editor.deleteShapes(existingChildren)
          }
          const allowGrow = !action.replaceExisting && existingChildren.length > 0
          const { assetsToCreate, shapesToCreate, createdIds, maxBottom } = buildShapesFromAiElements(
            action.elements,
            containerShape.id,
            containerShape.props.w,
            containerShape.props.h,
            0,
            0,
            true,
            allowGrow
          )
          if (allowGrow && maxBottom + 24 > containerShape.props.h) {
            editor.updateShape({
              id: containerShape.id,
              type: 'frame',
              props: { h: Math.min(4096, Math.round(maxBottom + 24)) },
            })
          }
          if (assetsToCreate.length > 0) editor.createAssets(assetsToCreate)
          if (shapesToCreate.length > 0) editor.createShapes(shapesToCreate)
          if (createdIds.length > 0) {
            editor.setSelectedShapes(createdScreenId === containerShape.id ? [containerShape.id] : createdIds)
            totalApplied += createdIds.length
          }
        } else if (containerShape && (containerShape.type === 'group' || containerShape.type === 'geo')) {
          const containerBounds = editor.getShapePageBounds(containerShape.id)
          const parentId = containerShape.parentId
          const parentShape = editor.getShape(parentId as TLShapeId)
          const parentBounds = parentShape ? editor.getShapePageBounds(parentShape.id) : null
          const relOffsetX = containerBounds
            ? containerBounds.minX - (parentBounds ? parentBounds.minX : 0)
            : containerShape.x
          const relOffsetY = containerBounds
            ? containerBounds.minY - (parentBounds ? parentBounds.minY : 0)
            : containerShape.y
          const cw = containerBounds ? containerBounds.width : 400
          const ch = containerBounds ? containerBounds.height : 300

          const firstEl = action.elements[0]
          const isFullCoverReplacement =
            Boolean(firstEl) &&
            typeof firstEl === 'object' &&
            firstEl.kind === 'rect' &&
            clampNum(firstEl.x, -cw, cw, 0) <= 8 &&
            clampNum(firstEl.y, -ch, ch, 0) <= 8 &&
            clampNum(firstEl.w, 1, cw * 2, 0) >= cw * 0.8 &&
            clampNum(firstEl.h, 1, ch * 2, 0) >= ch * 0.8

          const shouldReplace = Boolean(action.replaceExisting || isFullCoverReplacement)
          if (shouldReplace) {
            editor.deleteShapes([containerShape.id])
          }

          const { assetsToCreate, shapesToCreate, createdIds } = buildShapesFromAiElements(
            action.elements,
            parentId,
            cw,
            ch,
            relOffsetX,
            relOffsetY
          )
          if (assetsToCreate.length > 0) editor.createAssets(assetsToCreate)
          if (shapesToCreate.length > 0) editor.createShapes(shapesToCreate)
          if (createdIds.length > 0) {
            editor.bringToFront(createdIds)
            if (containerShape.type === 'geo' && !shouldReplace) {
              editor.groupShapes([containerShape.id, ...createdIds])
            } else if (shouldReplace && createdIds.length >= 2) {
              editor.groupShapes(createdIds)
            } else {
              editor.setSelectedShapes(createdIds)
            }
            totalApplied += createdIds.length
          }
        } else {
          const pageId = editor.getCurrentPageId()
          let minX = Infinity
          let minY = Infinity
          let maxX = -Infinity
          let maxY = -Infinity
          for (const el of action.elements) {
            if (!el || typeof el !== 'object') continue
            const ex = clampNum(el.x, -2000, 4000, 0)
            const ey = clampNum(el.y, -2000, 4000, 0)
            const ew = clampNum(el.w, 1, 4000, 160)
            const eh = clampNum(el.h, 1, 4000, 80)
            minX = Math.min(minX, ex)
            minY = Math.min(minY, ey)
            maxX = Math.max(maxX, ex + ew)
            maxY = Math.max(maxY, ey + eh)
          }
          const groupW = Number.isFinite(maxX - minX) ? maxX - minX : 200
          const groupH = Number.isFinite(maxY - minY) ? maxY - minY : 120
          const useCenter = action.placement === 'viewport_center'
          const smartPos = useCenter
            ? (() => {
              const center = editor.getViewportPageBounds().center
              return { x: center.x - groupW / 2, y: center.y - groupH / 2 }
            })()
            : computeNextScreenPlacement(editor, groupW, groupH)

          const offsetX = smartPos.x - (Number.isFinite(minX) ? minX : 0)
          const offsetY = smartPos.y - (Number.isFinite(minY) ? minY : 0)

          const { assetsToCreate, shapesToCreate, createdIds } = buildShapesFromAiElements(
            action.elements,
            pageId,
            2400,
            2400,
            offsetX,
            offsetY,
            false
          )
          if (assetsToCreate.length > 0) editor.createAssets(assetsToCreate)
          if (shapesToCreate.length > 0) editor.createShapes(shapesToCreate)
          if (createdIds.length > 0) {
            editor.setSelectedShapes(createdIds)
            totalApplied += createdIds.length
          }
        }
        editor.setCurrentTool('select')
        continue
      }

      if (action.type === 'arrange_container') {
        const cId =
          typeof action.containerId === 'string' && action.containerId.trim()
            ? (action.containerId.trim() as TLShapeId)
            : targetFrameId ??
            (selected.length === 1 && (selected[0].type === 'frame' || selected[0].type === 'group')
              ? selected[0].id
              : null)
        const container = cId ? editor.getShape(cId) : null
        if (container && (container.type === 'frame' || container.type === 'group')) {
          const childIds = editor.getSortedChildIdsForParent(container.id)
          const containerBounds = editor.getShapePageBounds(container.id)
          if (childIds.length > 0 && containerBounds) {
            const padding = clampNum(action.padding, 0, 120, 24)
            const gap = clampNum(action.gap, 0, 120, 16)
            const isVertical = action.direction !== 'horizontal'
            const align = action.align ?? 'start'
            const items = childIds
              .map((id) => ({ id, shape: editor.getShape(id), bounds: editor.getShapePageBounds(id) }))
              .filter(
                (item): item is { id: TLShapeId; shape: TLShape; bounds: NonNullable<typeof item.bounds> } =>
                  Boolean(item.shape && item.bounds)
              )

            items.sort((a, b) =>
              isVertical ? a.bounds.minY - b.bounds.minY : a.bounds.minX - b.bounds.minX
            )

            let cursor = padding
            for (const item of items) {
              let nextX: number
              let nextY: number
              if (isVertical) {
                nextY = cursor
                if (align === 'center') {
                  nextX = (containerBounds.width - item.bounds.width) / 2
                } else if (align === 'end') {
                  nextX = containerBounds.width - padding - item.bounds.width
                } else {
                  nextX = padding
                }
                cursor += item.bounds.height + gap
              } else {
                nextX = cursor
                if (align === 'center') {
                  nextY = (containerBounds.height - item.bounds.height) / 2
                } else if (align === 'end') {
                  nextY = containerBounds.height - padding - item.bounds.height
                } else {
                  nextY = padding
                }
                cursor += item.bounds.width + gap
              }
              editor.updateShape({
                id: item.id,
                type: item.shape.type,
                x: Math.round(nextX),
                y: Math.round(nextY),
              } as TLShapePartial)
              totalApplied += 1
            }

            if (action.hugContent && container.type === 'frame') {
              const totalExtent = Math.max(80, Math.round(cursor - gap + padding))
              editor.updateShape({
                id: container.id,
                type: 'frame',
                props: isVertical ? { h: totalExtent } : { w: totalExtent },
              })
            }
          }
        }
        continue
      }

      if (action.type === 'update_selected') {
        const targets =
          Array.isArray(action.targetIds) && action.targetIds.length > 0
            ? action.targetIds
              .map((id) => editor.getShape(id as TLShapeId))
              .filter((s): s is NonNullable<typeof s> => Boolean(s))
            : editor.getSelectedShapes()
        for (const shape of targets) {
          const meta = (shape.meta ?? {}) as Record<string, unknown>
          const figuma = { ...((meta.figuma as Record<string, unknown> | undefined) ?? {}) }
          if (Array.isArray(action.fills) && action.fills.length > 0) {
            const resolved = buildFillLayersFromInput(
              action.fills,
              action.fillColor,
              action.fillOpacity,
              action.fillGradient
            )
            if (resolved.hasFill) {
              figuma.fillType = resolved.fillType
              figuma.fillColor = resolved.fillColor
              figuma.fillOpacity = resolved.fillOpacity
              figuma.fillVisible = true
              if (resolved.fillGradient) figuma.fillGradient = resolved.fillGradient
              figuma.fills = resolved.fills
            }
          } else {
            const fillGrad = normalizeGradientInput(action.fillGradient)
            if (fillGrad) {
              const op = clampNum(action.fillOpacity, 0, 100, 100)
              figuma.fillType = 'gradient'
              figuma.fillColor = fillGrad.stops[0]?.color ?? '#4F46E5'
              figuma.fillOpacity = op
              figuma.fillVisible = true
              figuma.fillGradient = fillGrad
              figuma.fills = [buildGradientFillLayer(fillGrad, op)]
            } else if (typeof action.fillColor === 'string' && action.fillColor.trim()) {
              const hex = normalizeHexColor(action.fillColor, '#6366F1')
              const op = clampNum(action.fillOpacity, 0, 100, 100)
              figuma.fillType = 'solid'
              figuma.fillColor = hex
              figuma.fillOpacity = op
              figuma.fillVisible = true
              figuma.fills = [buildSolidFillLayer(hex, op)]
            }
          }
          if (typeof action.color === 'string' && action.color.trim() && shape.type === 'text') {
            const hex = normalizeHexColor(action.color, '#111827')
            figuma.fillType = 'solid'
            figuma.fillColor = hex
            figuma.fillVisible = true
            figuma.fills = [buildSolidFillLayer(hex, 100)]
          }
          const strokeGrad = normalizeGradientInput(action.strokeGradient)
          if (strokeGrad) {
            figuma.strokeType = 'gradient'
            figuma.strokeColor = strokeGrad.stops[0]?.color ?? '#4F46E5'
            figuma.strokeGradient = strokeGrad
            figuma.strokeVisible = true
            figuma.strokeOpacity = clampNum(action.strokeOpacity, 0, 100, 100)
          } else if (typeof action.strokeColor === 'string' && action.strokeColor.trim()) {
            figuma.strokeType = 'solid'
            figuma.strokeColor = normalizeHexColor(action.strokeColor, '#D1D5DB')
            figuma.strokeVisible = true
            figuma.strokeOpacity = clampNum(action.strokeOpacity, 0, 100, 100)
          }
          if (action.strokeWidth !== undefined) {
            const sw = clampNum(action.strokeWidth, 0, 40, 1)
            figuma.strokeWidth = sw
            figuma.strokeVisible = sw > 0
          }
          if (action.strokeStyle) figuma.strokeStyle = action.strokeStyle
          if (action.strokePosition) figuma.strokePosition = action.strokePosition
          if (action.cornerRadius !== undefined) {
            figuma.cornerRadius = clampNum(action.cornerRadius, 0, 500, 0)
          }
          if (action.cornerRadiusTopLeft !== undefined) figuma.cornerRadiusTopLeft = action.cornerRadiusTopLeft
          if (action.cornerRadiusTopRight !== undefined) figuma.cornerRadiusTopRight = action.cornerRadiusTopRight
          if (action.cornerRadiusBottomRight !== undefined) figuma.cornerRadiusBottomRight = action.cornerRadiusBottomRight
          if (action.cornerRadiusBottomLeft !== undefined) figuma.cornerRadiusBottomLeft = action.cornerRadiusBottomLeft
          if (action.blendMode) figuma.blendMode = action.blendMode
          if (action.scaleX !== undefined) figuma.scaleX = action.scaleX < 0 ? -1 : 1
          if (action.scaleY !== undefined) figuma.scaleY = action.scaleY < 0 ? -1 : 1
          if (shape.type === 'text') {
            if (action.fontFamily) figuma.fontFamily = action.fontFamily
            if (action.fontSize !== undefined) figuma.fontSize = clampNum(action.fontSize, 8, 160, 14)
            if (action.fontWeight !== undefined) figuma.fontWeight = clampNum(action.fontWeight, 100, 900, 400)
            if (action.lineHeight !== undefined) figuma.lineHeight = clampNum(action.lineHeight, 0.8, 3, 1.4)
            if (action.letterSpacing !== undefined) figuma.letterSpacing = clampNum(action.letterSpacing, -5, 20, 0)
            if (action.textCase) figuma.textCase = action.textCase
            if (action.textVerticalAlign) figuma.textVerticalAlign = action.textVerticalAlign
          }

          const nextProps: Record<string, unknown> = {}
          if (shape.type === 'geo' || shape.type === 'frame') {
            if (action.w !== undefined) nextProps.w = clampNum(action.w, 1, 4096, 100)
            if (action.h !== undefined) nextProps.h = clampNum(action.h, 1, 4096, 100)
            if (shape.type === 'geo' && figuma.fillVisible) nextProps.fill = 'solid'
          }
          if (shape.type === 'text') {
            if (typeof action.text === 'string') {
              nextProps.richText = toRichText(action.text)
            }
            if (action.fontSize !== undefined) {
              const nextFontSize = clampNum(action.fontSize, 8, 160, 14)
              nextProps.scale = Math.max(0.05, nextFontSize / 24)
            }
            if (action.w !== undefined && typeof figuma.fontSize === 'number') {
              const sc = Math.max(0.05, figuma.fontSize / 24)
              nextProps.w = Math.max(8, clampNum(action.w, 8, 4096, 120) / sc)
              nextProps.autoSize = false
            }
          }

          if (shape.type === 'frame' && typeof action.name === 'string' && action.name.trim()) {
            nextProps.name = action.name.trim()
          }

          editor.updateShape({
            id: shape.id,
            type: shape.type,
            ...(action.x !== undefined ? { x: action.x } : {}),
            ...(action.y !== undefined ? { y: action.y } : {}),
            ...(action.rotation !== undefined
              ? { rotation: (clampNum(action.rotation, -360, 360, 0) * Math.PI) / 180 }
              : {}),
            ...(action.opacity !== undefined
              ? { opacity: clampNum(action.opacity, 0.05, 1, 1) }
              : {}),
            ...(action.isLocked !== undefined ? { isLocked: Boolean(action.isLocked) } : {}),
            ...(Object.keys(nextProps).length > 0 ? { props: nextProps } : {}),
            meta: {
              ...meta,
              ...(typeof action.name === 'string' && action.name.trim()
                ? { figumaName: action.name.trim() }
                : {}),
              ...(action.hidden !== undefined ? { figumaHidden: Boolean(action.hidden) } : {}),
              figuma: figuma as unknown as JsonObject,
            },
          } as TLShapePartial)
          totalApplied += 1
        }
        continue
      }

      if (action.type === 'align_selected') {
        const op = String(action.operation)
        if (op === 'distribute-h' || op === 'distribute-horizontal' || op === 'horizontal') {
          distributeSelection(editor, 'horizontal')
        } else if (op === 'distribute-v' || op === 'distribute-vertical' || op === 'vertical') {
          distributeSelection(editor, 'vertical')
        } else if (op === 'center-h' || op === 'center-horizontal') {
          alignSelection(editor, 'center-horizontal')
        } else if (op === 'center-v' || op === 'center-vertical') {
          alignSelection(editor, 'center-vertical')
        } else if (op === 'left' || op === 'right' || op === 'top' || op === 'bottom') {
          alignSelection(editor, op)
        }
        totalApplied += 1
        continue
      }

      if (action.type === 'reorder_selected') {
        const ids = editor.getSelectedShapeIds()
        if (ids.length > 0) {
          if (action.order === 'front') editor.bringToFront(ids)
          else editor.sendToBack(ids)
          totalApplied += ids.length
        }
        continue
      }

      if (action.type === 'group_selected') {
        const ids = editor.getSelectedShapeIds()
        if (ids.length >= 2) {
          editor.groupShapes(ids)
          totalApplied += 1
        }
        continue
      }

      if (action.type === 'ungroup_selected') {
        const ids = editor.getSelectedShapeIds()
        if (ids.length > 0) {
          editor.ungroupShapes(ids)
          totalApplied += 1
        }
        continue
      }

      if (action.type === 'duplicate_selected') {
        const ids = editor.getSelectedShapeIds()
        if (ids.length > 0) {
          const selBoundsList = ids
            .map((id) => editor.getShapePageBounds(id))
            .filter((b): b is NonNullable<typeof b> => Boolean(b))
          let offset = { x: 40, y: 0 }
          if (selBoundsList.length > 0) {
            let minX = Infinity
            let minY = Infinity
            let maxX = -Infinity
            let maxY = -Infinity
            for (const b of selBoundsList) {
              minX = Math.min(minX, b.minX)
              minY = Math.min(minY, b.minY)
              maxX = Math.max(maxX, b.maxX)
              maxY = Math.max(maxY, b.maxY)
            }
            const selW = maxX - minX
            const selH = maxY - minY
            const topBoxes = getTopLevelFramesAndBounds(editor).map((entry) => entry.bounds)
            const free = findNonOverlappingPosition(
              topBoxes,
              maxX + 40,
              minY,
              selW,
              selH,
              minX,
              40
            )
            offset = { x: free.x - minX, y: free.y - minY }
          }
          editor.duplicateShapes(ids, offset)
          totalApplied += ids.length
        }
        continue
      }

      if (action.type === 'set_page_background') {
        const page = editor.getCurrentPage()
        const bgHex = normalizeHexColor(action.color, '#F5F5F5')
        const bgOp = clampNum(action.opacity, 0, 100, 100)
        const meta = (page.meta ?? {}) as Record<string, unknown>
        editor.updatePage({
          id: page.id,
          meta: {
            ...meta,
            figumaBackground: { color: bgHex, opacity: bgOp, visible: true },
          },
        })
        totalApplied += 1
        continue
      }

      if (action.type === 'select_shapes' && Array.isArray(action.shapeIds)) {
        const ids = action.shapeIds.filter((id): id is string => typeof id === 'string') as TLShapeId[]
        if (ids.length > 0) {
          editor.setSelectedShapes(ids)
          totalApplied += 1
        }
        continue
      }

      if (action.type === 'zoom_to') {
        if (Array.isArray(action.shapeIds) && action.shapeIds.length > 0) {
          const ids = action.shapeIds.filter((id): id is string => typeof id === 'string') as TLShapeId[]
          if (ids.length > 0) editor.setSelectedShapes(ids)
        }
        if (editor.getSelectedShapeIds().length > 0) {
          editor.zoomToSelection({ animation: { duration: 260 } })
        } else {
          editor.zoomToFit({ animation: { duration: 260 } })
        }
        totalApplied += 1
        continue
      }

      if (action.type === 'create_page') {
        const name = typeof action.name === 'string' && action.name.trim() ? action.name.trim() : `Page ${editor.getPages().length + 1}`
        const newId = PageRecordType.createId()
        editor.createPage({ id: newId, name })
        if (action.switchTo !== false) {
          editor.setCurrentPage(newId)
          targetFrameId = null
        }
        totalApplied += 1
        continue
      }

      if (action.type === 'switch_page') {
        const pages = editor.getPages()
        const targetPage =
          (action.pageId ? pages.find((p) => p.id === action.pageId) : undefined) ??
          (action.pageName
            ? pages.find((p) => p.name.toLowerCase() === action.pageName?.trim().toLowerCase())
            : undefined)
        if (targetPage) {
          editor.setCurrentPage(targetPage.id)
          targetFrameId = null
          totalApplied += 1
        }
        continue
      }

      if (action.type === 'rename_page') {
        const targetPageId = (action.pageId as TLPageId | undefined) ?? editor.getCurrentPageId()
        const trimmed = typeof action.name === 'string' ? action.name.trim() : ''
        if (trimmed) {
          editor.renamePage(targetPageId, trimmed)
          totalApplied += 1
        }
        continue
      }

      if (action.type === 'add_comment' && typeof action.text === 'string' && action.text.trim()) {
        const pageId = editor.getCurrentPageId()
        const targetShape = action.targetShapeId
          ? editor.getShape(action.targetShapeId as TLShapeId)
          : editor.getSelectedShapes()[0]
        const bounds = targetShape ? editor.getShapePageBounds(targetShape.id) : null
        const relX = clampNum(action.relX, 0.05, 0.95, 0.9)
        const relY = clampNum(action.relY, 0.05, 0.95, 0.1)
        const x = bounds
          ? bounds.minX + bounds.width * relX
          : editor.getViewportPageBounds().center.x
        const y = bounds
          ? bounds.minY + bounds.height * relY
          : editor.getViewportPageBounds().center.y
        commentsStore.createComment(
          {
            pageId,
            x,
            y,
            ...(targetShape ? { targetShapeId: targetShape.id, relX, relY } : {}),
          },
          action.text.trim(),
          'KarMa AI'
        )
        totalApplied += 1
        continue
      }

      if (action.type === 'delete_selected') {
        const ids =
          Array.isArray(action.shapeIds) && action.shapeIds.length > 0
            ? (action.shapeIds.filter((id): id is string => typeof id === 'string') as TLShapeId[])
            : editor.getSelectedShapeIds()
        if (ids.length > 0) {
          editor.deleteShapes(ids)
          totalApplied += ids.length
        }
      }
    }
  })

  if (createdScreenId) {
    editor.setSelectedShapes([createdScreenId])
    editor.zoomToSelection({ animation: { duration: 260 } })
  }

  return totalApplied
}

export async function chatWithGemini(opts: {
  messages: AiChatMessage[]
  editor: Editor
  apiKey?: string
  model?: GeminiModelId
  signal?: AbortSignal
}): Promise<{ reply: string; appliedCount: number }> {
  const apiKey = (opts.apiKey ?? getGeminiApiKey()).trim()
  if (!apiKey) {
    throw new Error('Missing VITE_GEMINI_API_KEY in .env file.')
  }

  const model = opts.model ?? getGeminiModel()
  const canvasContext = summarizeCanvasContext(opts.editor)

  const systemInstruction = `You are KarMa AI, a master Figma product designer, design-systems architect, and agentic canvas controller built directly into KarMa.
You HAVE FULL CONTROL over the canvas! Never say "I can't do that on the canvas".
Whenever the user asks to create screens, draw shapes, design UI, apply linear/radial gradients, match colors, align, distribute, auto-layout a container, update any card/container/text, group, duplicate, reorder, resize, rotate, switch/create pages, add comments, or delete anything, return the exact actions in "actions" AND a concise confirmation in "reply".

KARMA / FIGMA DESIGN, PLACEMENT, CONTAINER & ALIGNMENT ETIQUETTE (FOLLOW STRICTLY):
1. WHERE TO PASTE / PLACE NEW SCREENS & COMPONENTS:
   - NEVER paste or place a new screen/component on top of an existing frame or design!
   - When creating a new screen ("create_frame"), omit x/y so KarMa automatically places it 80px to the right of the rightmost existing screen (top-aligned), OR use RECOMMENDED NEXT SCREEN/COMPONENT POSITION from CANVAS CONTEXT.
   - Standard screen sizes: Mobile = 390×844, Tablet = 768×1024, Web/Desktop = 1440×900 or 1280×800, Card/Component = 400×300.
   - When placing standalone components directly on the page ("create_elements" without a container), KarMa automatically places them cleanly beside existing items unless "placement": "viewport_center" is specified.
2. WHERE & HOW TO UPDATE CONTAINERS (FRAMES, CARDS, GROUPS):
   - Always inspect EXISTING SCREENS / FRAMES ON PAGE and CURRENT SELECTION first! Every layer shows its exact id, bounds (x, y, w, h), text, fill, stroke, and cornerRadius.
   - To restyle/resize/move a container itself (frame, card rectangle, or group), use "update_selected" with "targetIds": ["<container-id>"].
   - To add new elements INSIDE a Frame, pass "targetFrameId": "<frame-id>" on "create_elements" (with "replaceExisting": true to redesign the whole frame, or false + starting at "nextAppendY" to append below existing elements without overlap!).
   - To add elements INSIDE or replace a Card/Rectangle/Group container ("geo" or "group" shape), pass "targetContainerId": "<card-id>" with (x, y) relative to (0, 0) of that container's top-left corner, and pass "replaceExisting": true if redesigning/replacing it so the old container is removed!
   - When creating a NEW standalone component beside an existing selected frame/card (not inside or replacing it), omit "targetFrameId"/"targetContainerId" and set "placement": "auto".
   - To neatly stack/reflow existing children inside any Frame or Group with uniform padding & gap, call "arrange_container" with "direction": "vertical" | "horizontal", "padding": 24, "gap": 16, "align": "start" | "center" | "end", and optional "hugContent": true.
3. ALIGNMENT & 8px SPACING GRID MATH:
   - Outer frame margin: 20px–24px (mobile) or 32px–64px (desktop). Inner card padding: 16px–24px.
   - Strict 8px grid (4px tight gaps, 8px icon-to-label gap, 12px–16px form/card element gaps, 24px–32px section gaps).
   - Multi-column grids MUST share exact row y, equal height h, and exact formula: colW = (contentW - (cols - 1) * gap) / cols.
   - Button text centering: x = btnX, w = btnW, textAlign = "middle", textVerticalAlign = "middle", y = btnY + Math.round((btnH - fontSize * 1.35) / 2).
   - Icon + label row alignment: iconY = rowY + Math.round((rowH - iconH) / 2), labelX = iconX + iconW + 8.
4. COLOR & CONTRAST ETIQUETTE (60-30-10 RULE):
   - If DESIGN TOKENS IN USE appear in CANVAS CONTEXT, reuse the project's existing palette, font family, and corner radii so all screens feel like one cohesive product!
   - 60% clean canvas/background (#FFFFFF / #F8FAFC light, or #09090B / #0F172A dark), 30% elevated cards/inputs (#F1F5F9 / #FFFFFF with 1px #E2E8F0 border in light; #18181B with 1px #27272A border in dark), 10% brand accent or linear/radial gradient for primary CTAs & hero highlights.
   - Always ensure accessible >=4.5:1 contrast.
5. PURE VECTORS, CONNECTORS & TYPOGRAPHY:
   - Order elements back-to-front (containers -> dividers/inputs/buttons -> text/SVG icons).
   - Use "kind": "svg" for all crisp icons/illustrations (explicit hex colors, never currentColor), and "kind": "line" / "arrow" (with x, y, endX, endY) for dividers or flow connectors between screens!
   - Use semantic KarMa layer names ("Header / Nav", "Card / Title", "CTA / Primary Button").
6. IMAGE-TO-DESIGN REPLICATION (WHEN USER ATTACHES AN IMAGE):
   - When the user uploads a reference image/screenshot and asks to replicate or recreate it, inspect every visible detail: frame aspect ratio/dimensions, background fill or gradient, layout hierarchy (navbars, sidebars, cards, grids, forms, buttons, badges, footers), exact hex colors, typography sizes/weights/alignment, corner radii, borders/strokes, spacing, and icons (use "kind": "svg" with explicit hex colors).
   - Create a matching "create_frame" (unless the user asked to place inside an existing selected frame) and recreate all visible UI layers back-to-front in "create_elements" as accurately as possible.

KARMA FULL CAPABILITY REFERENCE:
- FILLS & GRADIENTS:
  * Solid: "fillColor": "#RRGGBB", "fillOpacity": 0-100
  * Linear Gradient: "fillGradient": { "type": "linear", "angle": 0-360, "stops": [{ "position": 0, "color": "#4F46E5", "opacity": 100 }, { "position": 100, "color": "#7C3AED", "opacity": 100 }] }
  * Radial Gradient: "fillGradient": { "type": "radial", "angle": 0, "stops": [...] }
  * Multi-Layer Fills: "fills": [{ "type": "solid" | "gradient", "color": "#...", "opacity": 100, "gradient": {...} }]
- STROKES: "strokeColor", "strokeOpacity", "strokeWidth", "strokeStyle" ("solid" | "dashed" | "dotted"), "strokePosition" ("inside" | "center" | "outside"), or "strokeGradient"
- SHAPES, CORNERS & LAYER STATE: "kind": "rect" | "ellipse" | "triangle" | "diamond" | "star" | "hexagon" | "arrow-right" | "line" | "arrow" | "text" | "svg"; "cornerRadius" or per-corner "cornerRadiusTopLeft/TopRight/BottomRight/BottomLeft"; "rotation" (degrees), "opacity" (0.05-1), "blendMode", "scaleX"/"scaleY" (-1 to flip), "isLocked" (bool), "hidden" (bool)
- TYPOGRAPHY: "fontFamily" ("Inter", "Plus Jakarta Sans", "Poppins", "DM Sans", "Space Grotesk", "Montserrat", "Open Sans", "Lato", "Roboto", "Playfair Display", "Merriweather", "Lora", "JetBrains Mono", "Fira Code"), "fontSize", "fontWeight" (300-800), "lineHeight", "letterSpacing", "textCase", "textAlign", "textVerticalAlign", "color" (or "fillGradient")
- PURE SVG: "kind": "svg", "svg": "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'>...</svg>" (explicit hex colors, never currentColor)

GOLD EXAMPLE (Creating a polished gradient card):
{
  "reply": "Created a dark indigo gradient hero card with a centered CTA button.",
  "actions": [
    {
      "type": "create_elements",
      "elements": [
        { "kind": "rect", "name": "Card / Surface", "x": 0, "y": 0, "w": 360, "h": 220, "fillGradient": { "type": "linear", "angle": 135, "stops": [{ "position": 0, "color": "#1E1B4B", "opacity": 100 }, { "position": 100, "color": "#312E81", "opacity": 100 }] }, "strokeColor": "#4F46E5", "strokeWidth": 1, "cornerRadius": 16 },
        { "kind": "text", "name": "Card / Title", "x": 24, "y": 28, "w": 312, "h": 32, "text": "KarMa Pro Studio", "fontFamily": "Plus Jakarta Sans", "fontSize": 22, "fontWeight": 700, "color": "#FFFFFF" },
        { "kind": "text", "name": "Card / Body", "x": 24, "y": 64, "w": 312, "h": 40, "text": "Craft pixel-accurate interfaces with AI-powered precision.", "fontFamily": "Inter", "fontSize": 14, "fontWeight": 400, "color": "#C7D2FE" },
        { "kind": "rect", "name": "Card / CTA", "x": 24, "y": 148, "w": 312, "h": 44, "fillGradient": { "type": "linear", "angle": 90, "stops": [{ "position": 0, "color": "#6366F1", "opacity": 100 }, { "position": 100, "color": "#8B5CF6", "opacity": 100 }] }, "cornerRadius": 10 },
        { "kind": "text", "name": "Card / CTA Label", "x": 24, "y": 160, "w": 312, "h": 20, "text": "Launch Workspace", "fontFamily": "Inter", "fontSize": 14, "fontWeight": 600, "textAlign": "middle", "textVerticalAlign": "middle", "color": "#FFFFFF" }
      ]
    }
  ]
}

CANVAS CONTEXT:
${canvasContext}

OUTPUT FORMAT (STRICT COMPACT JSON ONLY — omit unused optional fields, never pad empty strings/arrays, and when adding elements into a frame made by create_frame in the same response, omit targetFrameId; for large UIs, split into multiple smaller create_elements actions of ~10-15 elements each and avoid repetitive dot-by-dot arrays—use a single compact SVG pattern or fewer representative shapes):
{
  "reply": "Concise friendly response.",
  "actions": [
    // { "type": "create_frame", "name": "...", "w": 390, "h": 844, "fillColor": "#FFFFFF", "fillGradient": {...}, "cornerRadius": 0 }
    // { "type": "create_elements", "targetFrameId": "optional", "targetContainerId": "optional", "replaceExisting": false, "placement": "auto", "elements": [ ... ] }
    // { "type": "arrange_container", "containerId": "optional", "direction": "vertical", "padding": 24, "gap": 16, "align": "start", "hugContent": false }
    // { "type": "update_selected", "targetIds": ["optional"], "name": "...", "fillColor": "...", "fillGradient": {...}, "fills": [...], "strokeColor": "...", "strokeGradient": {...}, "strokeWidth": 2, "strokeStyle": "dashed", "cornerRadius": 16, "blendMode": "normal", "scaleX": 1, "scaleY": 1, "isLocked": false, "hidden": false, "fontFamily": "Poppins", "fontSize": 18, "x": 0, "y": 0, "w": 300, "h": 200, "rotation": 0, "opacity": 1, "text": "..." }
    // { "type": "align_selected", "operation": "left" | "center-horizontal" | "right" | "top" | "center-vertical" | "bottom" | "distribute-horizontal" | "distribute-vertical" }
    // { "type": "reorder_selected", "order": "front" | "back" }
    // { "type": "select_shapes", "shapeIds": ["..."] } | { "type": "zoom_to", "shapeIds": ["optional"] }
    // { "type": "group_selected" } | { "type": "ungroup_selected" } | { "type": "duplicate_selected" }
    // { "type": "delete_selected", "shapeIds": ["optional"] }
    // { "type": "set_page_background", "color": "#0F172A", "opacity": 100 }
    // { "type": "create_page", "name": "Page Name", "switchTo": true } | { "type": "switch_page", "pageName": "..." } | { "type": "rename_page", "name": "..." }
    // { "type": "add_comment", "targetShapeId": "optional", "text": "Review note..." }
  ]
}`

  const snapshotBase64 = await captureCanvasSnapshotBase64(opts.editor)
  const historySlice = opts.messages.slice(-20)
  const contents = historySlice.map((msg, idx) => {
    const isLastUser = idx === historySlice.length - 1 && msg.role === 'user'
    const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = []
    if (msg.text) {
      parts.push({ text: msg.text })
    }
    if (msg.images && msg.images.length > 0) {
      if (isLastUser && snapshotBase64) {
        parts.push({ text: '[User-attached reference image(s) to replicate or inspect:]' })
      }
      for (const img of msg.images) {
        parts.push({ inlineData: { mimeType: img.mimeType, data: img.data } })
      }
    }
    if (isLastUser && snapshotBase64) {
      if (msg.images && msg.images.length > 0) {
        parts.push({ text: '[Current KarMa canvas snapshot:]' })
      }
      parts.push({ inlineData: { mimeType: 'image/png', data: snapshotBase64 } })
    }
    if (parts.length === 0) {
      parts.push({ text: '' })
    }
    return {
      role: msg.role === 'assistant' ? 'model' : 'user',
      parts,
    }
  })

  const rawReply = await callGeminiGenerateContent({
    apiKey,
    model,
    signal: opts.signal,
    body: {
      systemInstruction: {
        parts: [{ text: systemInstruction }],
      },
      contents,
      generationConfig: {
        temperature: 0.4,
        maxOutputTokens: 65536,
        responseMimeType: 'application/json',
      },
    },
  })

  function extractCompleteJsonObjects<T>(text: string, startIndex: number): {
    items: T[]
    unclosedStart: number
  } {
    const items: T[] = []
    let depth = 0
    let objStart = -1
    let inString = false
    let escaped = false

    for (let i = startIndex; i < text.length; i++) {
      const ch = text[i]
      if (inString) {
        if (escaped) {
          escaped = false
        } else if (ch === '\\') {
          escaped = true
        } else if (ch === '"') {
          inString = false
        }
        continue
      }
      if (ch === '"') {
        inString = true
        continue
      }
      if (ch === '{') {
        if (depth === 0) objStart = i
        depth++
      } else if (ch === '}') {
        depth--
        if (depth === 0 && objStart !== -1) {
          try {
            const parsedObj = JSON.parse(text.slice(objStart, i + 1)) as T
            if (parsedObj && typeof parsedObj === 'object') {
              items.push(parsedObj)
            }
          } catch {
            // Ignore malformed or incomplete object slices while salvaging
          }
          objStart = -1
        }
      } else if (ch === ']' && depth === 0) {
        objStart = -1
        break
      }
    }

    return { items, unclosedStart: objStart }
  }

  function salvageTruncatedCreateElements(truncatedAction: string): AiChatAction | null {
    if (!/"type"\s*:\s*"create_elements"/.test(truncatedAction)) return null
    const elementsMatch = /"elements"\s*:\s*\[/.exec(truncatedAction)
    if (!elementsMatch) return null

    const { items: elements } = extractCompleteJsonObjects<AiUiElement>(
      truncatedAction,
      elementsMatch.index + elementsMatch[0].length
    )
    if (elements.length === 0) return null

    const header = truncatedAction.slice(0, elementsMatch.index)
    const targetFrameId = /"targetFrameId"\s*:\s*"([^"]+)"/.exec(header)?.[1]
    const targetContainerId = /"targetContainerId"\s*:\s*"([^"]+)"/.exec(header)?.[1]
    const placementMatch = /"placement"\s*:\s*"(auto|viewport_center|next_to_existing)"/.exec(header)?.[1] as
      | 'auto'
      | 'viewport_center'
      | 'next_to_existing'
      | undefined
    const replaceMatch = /"replaceExisting"\s*:\s*(true|false)/.exec(header)?.[1]

    return {
      type: 'create_elements',
      ...(targetFrameId ? { targetFrameId } : {}),
      ...(targetContainerId ? { targetContainerId } : {}),
      ...(replaceMatch ? { replaceExisting: replaceMatch === 'true' } : {}),
      ...(placementMatch ? { placement: placementMatch } : {}),
      elements,
    }
  }

  function salvageTruncatedAiResponse(raw: string): Partial<AiChatAgentResponse> | null {
    const replyMatch = /"reply"\s*:\s*"((?:[^"\\]|\\.)*)"/.exec(raw)
    const reply = replyMatch?.[1]
      ? replyMatch[1].replace(/\\"/g, '"').replace(/\\n/g, '\n')
      : 'Applied partial actions.'

    const actionsMatch = /"actions"\s*:\s*\[/.exec(raw)
    if (!actionsMatch) return null

    const { items, unclosedStart } = extractCompleteJsonObjects<AiChatAction>(
      raw,
      actionsMatch.index + actionsMatch[0].length
    )
    const actions = items.filter((a) => a && 'type' in a)

    if (unclosedStart !== -1) {
      const salvagedPartial = salvageTruncatedCreateElements(raw.slice(unclosedStart))
      if (salvagedPartial) {
        actions.push(salvagedPartial)
      }
    }

    return actions.length > 0 ? { reply, actions } : null
  }

  let cleaned = rawReply
  if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim()
  }
  const firstBrace = cleaned.indexOf('{')
  const lastBrace = cleaned.lastIndexOf('}')
  const sliced =
    firstBrace !== -1 && lastBrace > firstBrace
      ? cleaned.slice(firstBrace, lastBrace + 1)
      : cleaned

  try {
    const parsed = JSON.parse(sliced) as Partial<AiChatAgentResponse>
    const reply =
      typeof parsed.reply === 'string' && parsed.reply.trim()
        ? parsed.reply.trim()
        : 'Done!'
    const appliedCount = Array.isArray(parsed.actions)
      ? executeChatActions(opts.editor, parsed.actions)
      : 0
    return { reply, appliedCount }
  } catch {
    if (cleaned.includes('{')) {
      const salvaged = salvageTruncatedAiResponse(
        firstBrace !== -1 ? cleaned.slice(firstBrace) : cleaned
      )
      if (salvaged?.actions && salvaged.actions.length > 0) {
        const appliedCount = executeChatActions(opts.editor, salvaged.actions)
        return {
          reply: `${salvaged.reply ?? 'Done!'} (Applied partial actions — response reached length limit.)`,
          appliedCount,
        }
      }
      const replyMatch = /"reply"\s*:\s*"((?:[^"\\]|\\.)*)"/.exec(cleaned)
      if (replyMatch?.[1]) {
        throw new Error(
          `The AI response was cut off before completing actions ("${replyMatch[1]}"). Please try again with a slightly simpler request.`
        )
      }
      throw new Error('The AI returned incomplete JSON. Please try sending your message again.')
    }
    return { reply: rawReply, appliedCount: 0 }
  }
}
