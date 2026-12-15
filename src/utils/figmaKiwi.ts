import { deflateSync, inflateSync, unzlibSync } from 'fflate'
import { decompress as decompressZstd } from 'fzstd'
import {
  ByteBuffer,
  compileSchema,
  decodeBinarySchema,
  encodeBinarySchema,
  parseSchema,
  type Schema,
} from 'kiwi-schema'
import {
  AssetRecordType,
  createShapeId,
  toRichText,
  type Editor,
  type JsonObject,
  type TLAssetId,
  type TLFrameShape,
  type TLGeoShape,
  type TLParentId,
  type TLShape,
  type TLShapeId,
  type TLShapePartial,
  type TLTextShape,
  type VecLike,
} from 'tldraw'
import {
  applyTextCase,
  getResolvedFigumaStyle,
  type FigumaBlendMode,
  type FigumaFillLayer,
  type FigumaGradientStop,
  type FigumaStrokeCap,
  type FigumaStrokeJoin,
  type FigumaStrokePosition,
  type FigumaStrokeStyle,
  type FigumaStyleMeta,
  type FigumaTextCase,
} from './figumaStyle'

// ---------------------------------------------------------------------------
// Minimal Figma Kiwi Schema for encoding Figuma -> Figma clipboard
// ---------------------------------------------------------------------------
const FIGMA_CLIPBOARD_SCHEMA_TEXT = `
package figma;

enum MessageType {
  JOIN_START = 0;
  NODE_CHANGES = 1;
  USER_CHANGES = 2;
}

enum NodeType {
  NONE = 0;
  DOCUMENT = 1;
  CANVAS = 2;
  GROUP = 3;
  FRAME = 4;
  BOOLEAN_OPERATION = 5;
  VECTOR = 6;
  STAR = 7;
  LINE = 8;
  ELLIPSE = 9;
  RECTANGLE = 10;
  REGULAR_POLYGON = 11;
  ROUNDED_RECTANGLE = 12;
  TEXT = 13;
  SLICE = 14;
  SYMBOL = 15;
  INSTANCE = 16;
  SECTION = 21;
}

enum NodePhase {
  CREATED = 0;
  REMOVED = 1;
}

enum BlendMode {
  PASS_THROUGH = 0;
  NORMAL = 1;
  DARKEN = 2;
  MULTIPLY = 3;
  LINEAR_BURN = 4;
  COLOR_BURN = 5;
  LIGHTEN = 6;
  SCREEN = 7;
  LINEAR_DODGE = 8;
  COLOR_DODGE = 9;
  OVERLAY = 10;
  SOFT_LIGHT = 11;
  HARD_LIGHT = 12;
  DIFFERENCE = 13;
  EXCLUSION = 14;
  HUE = 15;
  SATURATION = 16;
  COLOR = 17;
  LUMINOSITY = 18;
}

enum PaintType {
  SOLID = 0;
  GRADIENT_LINEAR = 1;
  GRADIENT_RADIAL = 2;
  GRADIENT_ANGULAR = 3;
  GRADIENT_DIAMOND = 4;
  IMAGE = 5;
}

enum StrokeAlign {
  CENTER = 0;
  INSIDE = 1;
  OUTSIDE = 2;
}

enum StrokeCap {
  NONE = 0;
  ROUND = 1;
  SQUARE = 2;
}

enum StrokeJoin {
  MITER = 0;
  BEVEL = 1;
  ROUND = 2;
}

enum TextAlignHorizontal {
  LEFT = 0;
  CENTER = 1;
  RIGHT = 2;
  JUSTIFIED = 3;
}

enum TextCase {
  ORIGINAL = 0;
  UPPER = 1;
  LOWER = 2;
  TITLE = 3;
}

enum NumberUnits {
  RAW = 0;
  PIXELS = 1;
  PERCENT = 2;
}

struct GUID {
  uint sessionID;
  uint localID;
}

struct ParentIndex {
  GUID guid;
  string position;
}

struct Vector {
  float x;
  float y;
}

struct Matrix {
  float m00;
  float m01;
  float m02;
  float m10;
  float m11;
  float m12;
}

struct Color {
  float r;
  float g;
  float b;
  float a;
}

struct ColorStop {
  Color color;
  float position;
}

struct Number {
  float value;
  NumberUnits units;
}

struct FontName {
  string family;
  string style;
  string postscript;
}

message Paint {
  PaintType type = 1;
  Color color = 2;
  float opacity = 3;
  bool visible = 4;
  BlendMode blendMode = 5;
  Matrix transform = 6;
  ColorStop[] stops = 7;
}

message TextData {
  string characters = 1;
}

message Blob {
  byte[] bytes = 1;
}

message NodeChange {
  GUID guid = 1;
  NodePhase phase = 2;
  ParentIndex parentIndex = 3;
  NodeType type = 4;
  string name = 5;
  bool visible = 6;
  float opacity = 8;
  BlendMode blendMode = 9;
  Vector size = 11;
  Matrix transform = 12;
  float[] dashPattern = 13;
  Paint[] fillPaints = 22;
  Paint[] strokePaints = 23;
  float strokeWeight = 24;
  StrokeAlign strokeAlign = 25;
  StrokeCap strokeCap = 26;
  StrokeJoin strokeJoin = 27;
  float cornerRadius = 28;
  bool rectangleCornerRadiiIndependent = 29;
  float rectangleTopLeftCornerRadius = 30;
  float rectangleTopRightCornerRadius = 31;
  float rectangleBottomLeftCornerRadius = 32;
  float rectangleBottomRightCornerRadius = 33;
  bool clipsContent = 34;
  float fontSize = 35;
  FontName fontName = 36;
  TextAlignHorizontal textAlignHorizontal = 37;
  Number letterSpacing = 38;
  Number lineHeight = 39;
  TextCase textCase = 40;
  TextData textData = 41;
  int count = 42;
}

message Message {
  MessageType type = 1;
  uint sessionID = 2;
  uint ackID = 3;
  NodeChange[] nodeChanges = 4;
  Blob[] blobs = 5;
}
`

let cachedEncoderSchema: ReturnType<typeof compileSchema> | null = null
let cachedEncoderSchemaBytes: Uint8Array | null = null

function getEncoderCodec() {
  if (!cachedEncoderSchema || !cachedEncoderSchemaBytes) {
    const parsed: Schema = parseSchema(FIGMA_CLIPBOARD_SCHEMA_TEXT)
    cachedEncoderSchemaBytes = encodeBinarySchema(parsed)
    cachedEncoderSchema = compileSchema(parsed)
  }
  return {
    schemaBytes: cachedEncoderSchemaBytes,
    codec: cachedEncoderSchema,
  }
}

// ---------------------------------------------------------------------------
// Base64 & Binary Helpers
// ---------------------------------------------------------------------------
function bytesToBase64(bytes: Uint8Array): string {
  let binary = ''
  const chunkSize = 0x8000
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize)
    binary += String.fromCharCode(...slice)
  }
  return btoa(binary)
}

function base64ToBytes(base64: string): Uint8Array {
  const cleaned = base64.replace(/\s+/g, '')
  const binary = atob(cleaned)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i)
  }
  return bytes
}

function decompressChunk(chunk: Uint8Array): Uint8Array {
  // Zstandard magic: 0x28 0xB5 0x2F 0xFD
  if (
    chunk.length >= 4 &&
    chunk[0] === 0x28 &&
    chunk[1] === 0xb5 &&
    chunk[2] === 0x2f &&
    chunk[3] === 0xfd
  ) {
    return decompressZstd(chunk)
  }
  try {
    return inflateSync(chunk)
  } catch {
    return unzlibSync(chunk)
  }
}

function readUint32LE(buf: Uint8Array, offset: number): number {
  return (
    (buf[offset] |
      (buf[offset + 1] << 8) |
      (buf[offset + 2] << 16) |
      (buf[offset + 3] << 24)) >>>
    0
  )
}

function writeUint32LE(buf: Uint8Array, offset: number, value: number): void {
  buf[offset] = value & 0xff
  buf[offset + 1] = (value >>> 8) & 0xff
  buf[offset + 2] = (value >>> 16) & 0xff
  buf[offset + 3] = (value >>> 24) & 0xff
}

// ---------------------------------------------------------------------------
// Figma Clipboard Detection & Decoding (Figma -> Figuma)
// ---------------------------------------------------------------------------
const FIGMA_BUFFER_REGEX = /<!--\(figma\)([\s\S]*?)\(\/figma\)-->/

export function hasFigmaClipboardData(html: string): boolean {
  return FIGMA_BUFFER_REGEX.test(html)
}

interface FigmaGuid {
  sessionID: number
  localID: number
}

interface FigmaMatrix {
  m00?: number
  m01?: number
  m02?: number
  m10?: number
  m11?: number
  m12?: number
}

interface FigmaColor {
  r: number
  g: number
  b: number
  a: number
}

interface FigmaPaint {
  type?: string | number
  color?: FigmaColor
  opacity?: number
  visible?: boolean
  blendMode?: string | number
  transform?: FigmaMatrix
  stops?: Array<{ color: FigmaColor; position: number }>
  image?: { hash?: Uint8Array | number[] }
  imageScaleMode?: string | number
}

interface FigmaPathRef {
  windingRule?: string | number
  commandsBlob?: number
}

interface FigmaNodeChange {
  guid?: FigmaGuid
  phase?: string | number
  parentIndex?: { guid?: FigmaGuid; position?: string }
  type?: string | number
  name?: string
  visible?: boolean
  opacity?: number
  blendMode?: string | number
  size?: { x: number; y: number }
  transform?: FigmaMatrix
  dashPattern?: number[]
  fillPaints?: FigmaPaint[]
  strokePaints?: FigmaPaint[]
  strokeWeight?: number
  strokeAlign?: string | number
  strokeCap?: string | number
  strokeJoin?: string | number
  cornerRadius?: number
  rectangleCornerRadiiIndependent?: boolean
  rectangleTopLeftCornerRadius?: number
  rectangleTopRightCornerRadius?: number
  rectangleBottomLeftCornerRadius?: number
  rectangleBottomRightCornerRadius?: number
  clipsContent?: boolean
  fontSize?: number
  fontName?: { family?: string; style?: string; postscript?: string }
  textAlignHorizontal?: string | number
  letterSpacing?: { value: number; units?: string | number }
  lineHeight?: { value: number; units?: string | number }
  textCase?: string | number
  textData?: {
    characters?: string
    characterStyleIDs?: number[]
    styleOverrideTable?: Array<{
      styleID?: number
      fontSize?: number
      fontName?: { family?: string; style?: string; postscript?: string }
      textCase?: string | number
      letterSpacing?: { value: number; units?: string | number }
      lineHeight?: { value: number; units?: string | number }
      fillPaints?: FigmaPaint[]
    }>
  }
  fillGeometry?: FigmaPathRef[]
  strokeGeometry?: FigmaPathRef[]
  vectorData?: { vectorNetworkBlob?: number }
  count?: number
}

interface DecodedFigmaMessage {
  nodeChanges?: FigmaNodeChange[]
  blobs?: Array<{ bytes?: Uint8Array }>
}

export function decodeFigKiwiBuffer(buffer: Uint8Array): DecodedFigmaMessage {
  const header = String.fromCharCode(...buffer.subarray(0, 8))
  if (header !== 'fig-kiwi') {
    throw new Error('Invalid fig-kiwi header')
  }

  let offset = 12 // 8 bytes magic + 4 bytes version
  const chunks: Uint8Array[] = []

  while (offset + 4 <= buffer.length) {
    const len = readUint32LE(buffer, offset)
    offset += 4
    if (offset + len > buffer.length) break
    const compressed = buffer.subarray(offset, offset + len)
    offset += len
    chunks.push(decompressChunk(compressed))
  }

  if (chunks.length < 2) {
    throw new Error('fig-kiwi buffer missing schema or message chunk')
  }

  const schema = decodeBinarySchema(new ByteBuffer(chunks[0]))
  const compiled = compileSchema(schema) as {
    decodeMessage: (buf: Uint8Array) => DecodedFigmaMessage
  }
  return compiled.decodeMessage(chunks[1])
}

function guidKey(guid?: FigmaGuid): string {
  if (!guid) return '0:0'
  return `${guid.sessionID ?? 0}:${guid.localID ?? 0}`
}

function figmaColorToHex(color?: FigmaColor): string {
  if (!color) return '#000000'
  const r = Math.max(0, Math.min(255, Math.round((color.r ?? 0) * 255)))
  const g = Math.max(0, Math.min(255, Math.round((color.g ?? 0) * 255)))
  const b = Math.max(0, Math.min(255, Math.round((color.b ?? 0) * 255)))
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`.toUpperCase()
}

function hexToFigmaColor(hex: string, opacityPercent = 100): FigmaColor {
  const cleaned = hex.trim().replace('#', '')
  let r = 0
  let g = 0
  let b = 0
  if (cleaned.length === 3) {
    r = parseInt(cleaned[0] + cleaned[0], 16) / 255
    g = parseInt(cleaned[1] + cleaned[1], 16) / 255
    b = parseInt(cleaned[2] + cleaned[2], 16) / 255
  } else if (cleaned.length >= 6) {
    r = parseInt(cleaned.slice(0, 2), 16) / 255
    g = parseInt(cleaned.slice(2, 4), 16) / 255
    b = parseInt(cleaned.slice(4, 6), 16) / 255
  }
  return {
    r: Number.isFinite(r) ? r : 0,
    g: Number.isFinite(g) ? g : 0,
    b: Number.isFinite(b) ? b : 0,
    a: Math.max(0, Math.min(1, opacityPercent / 100)),
  }
}

function mapFigmaBlendMode(mode?: string | number): FigumaBlendMode {
  const s = String(mode ?? 'PASS_THROUGH').toUpperCase()
  switch (s) {
    case 'MULTIPLY':
    case '3':
      return 'multiply'
    case 'SCREEN':
    case '7':
      return 'screen'
    case 'OVERLAY':
    case '10':
      return 'overlay'
    case 'DARKEN':
    case '2':
      return 'darken'
    case 'LIGHTEN':
    case '6':
      return 'lighten'
    case 'COLOR_DODGE':
    case '9':
      return 'color-dodge'
    case 'COLOR_BURN':
    case '5':
      return 'color-burn'
    case 'HARD_LIGHT':
    case '12':
      return 'hard-light'
    case 'SOFT_LIGHT':
    case '11':
      return 'soft-light'
    case 'DIFFERENCE':
    case '13':
      return 'difference'
    case 'EXCLUSION':
    case '14':
      return 'exclusion'
    default:
      return 'normal'
  }
}

function mapFigumaBlendModeToFigma(mode?: FigumaBlendMode): string {
  switch (mode) {
    case 'multiply':
      return 'MULTIPLY'
    case 'screen':
      return 'SCREEN'
    case 'overlay':
      return 'OVERLAY'
    case 'darken':
      return 'DARKEN'
    case 'lighten':
      return 'LIGHTEN'
    case 'color-dodge':
      return 'COLOR_DODGE'
    case 'color-burn':
      return 'COLOR_BURN'
    case 'hard-light':
      return 'HARD_LIGHT'
    case 'soft-light':
      return 'SOFT_LIGHT'
    case 'difference':
      return 'DIFFERENCE'
    case 'exclusion':
      return 'EXCLUSION'
    default:
      return 'PASS_THROUGH'
  }
}

function mapFigmaPaintsToFiguma(paints?: FigmaPaint[]): FigumaFillLayer[] {
  if (!paints || paints.length === 0) return []
  const layers: FigumaFillLayer[] = []

  paints.forEach((paint, idx) => {
    const pType = String(paint.type ?? 'SOLID').toUpperCase()
    const visible = paint.visible !== false
    const opacity = Math.round((paint.opacity ?? 1) * (paint.color?.a ?? 1) * 100)

    if (pType === 'SOLID' || pType === '0') {
      layers.push({
        id: `fill-${idx}`,
        type: 'solid',
        color: figmaColorToHex(paint.color),
        opacity,
        visible,
      })
    } else if (
      pType === 'GRADIENT_LINEAR' ||
      pType === '1' ||
      pType === 'GRADIENT_RADIAL' ||
      pType === '2'
    ) {
      const stops: FigumaGradientStop[] = (paint.stops ?? []).map((st, sIdx) => ({
        id: `stop-${sIdx}`,
        position: Math.round((st.position ?? 0) * 100),
        color: figmaColorToHex(st.color),
        opacity: Math.round((st.color?.a ?? 1) * 100),
      }))
      if (stops.length >= 2) {
        const m = paint.transform
        const angleRad = m ? Math.atan2(m.m10 ?? 0, m.m00 ?? 1) : Math.PI / 2
        const angleDeg = Math.round(((angleRad * 180) / Math.PI + 360) % 360)
        layers.push({
          id: `fill-${idx}`,
          type: 'gradient',
          color: stops[0].color,
          opacity: Math.round((paint.opacity ?? 1) * 100),
          visible,
          gradient: {
            type: pType === 'GRADIENT_RADIAL' || pType === '2' ? 'radial' : 'linear',
            angle: angleDeg,
            stops,
          },
        })
      }
    }
  })

  return layers
}

/**
 * Decodes Figma's binary path command blob into an SVG path string.
 * Command bytes: 0=end, 1=M(x,y), 2=L(x,y), 3=Q(cx,cy,x,y), 4=C(c1x,c1y,c2x,c2y,x,y), 5=Z
 */
function decodeFigmaPathBlob(bytes: Uint8Array): string {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let i = 0
  const parts: string[] = []

  while (i < bytes.length) {
    const cmd = bytes[i++]
    if (cmd === 0) break
    if (cmd === 1 && i + 8 <= bytes.length) {
      const x = view.getFloat32(i, true)
      const y = view.getFloat32(i + 4, true)
      i += 8
      parts.push(`M${x.toFixed(2)} ${y.toFixed(2)}`)
    } else if (cmd === 2 && i + 8 <= bytes.length) {
      const x = view.getFloat32(i, true)
      const y = view.getFloat32(i + 4, true)
      i += 8
      parts.push(`L${x.toFixed(2)} ${y.toFixed(2)}`)
    } else if (cmd === 3 && i + 16 <= bytes.length) {
      const cx = view.getFloat32(i, true)
      const cy = view.getFloat32(i + 4, true)
      const x = view.getFloat32(i + 8, true)
      const y = view.getFloat32(i + 12, true)
      i += 16
      parts.push(`Q${cx.toFixed(2)} ${cy.toFixed(2)} ${x.toFixed(2)} ${y.toFixed(2)}`)
    } else if (cmd === 4 && i + 24 <= bytes.length) {
      const c1x = view.getFloat32(i, true)
      const c1y = view.getFloat32(i + 4, true)
      const c2x = view.getFloat32(i + 8, true)
      const c2y = view.getFloat32(i + 12, true)
      const x = view.getFloat32(i + 16, true)
      const y = view.getFloat32(i + 20, true)
      i += 24
      parts.push(
        `C${c1x.toFixed(2)} ${c1y.toFixed(2)} ${c2x.toFixed(2)} ${c2y.toFixed(2)} ${x.toFixed(2)} ${y.toFixed(2)}`
      )
    } else if (cmd === 5) {
      parts.push('Z')
    } else {
      break
    }
  }

  return parts.join(' ')
}

function sanitizeJsonValue<T>(value: T): T {
  if (value === null || value === undefined) return value
  if (typeof value === 'number') {
    return (Number.isFinite(value) ? value : 0) as unknown as T
  }
  if (Array.isArray(value)) {
    return value
      .filter((v) => v !== undefined)
      .map((v) => sanitizeJsonValue(v)) as unknown as T
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = sanitizeJsonValue(v)
      }
    }
    return out as T
  }
  return value
}

function buildStyleMetaFromFigmaNode(node: FigmaNodeChange): FigumaStyleMeta {
  const fills = mapFigmaPaintsToFiguma(node.fillPaints)
  const visibleStroke = (node.strokePaints ?? []).find((p) => p.visible !== false)
  const strokeOpacity = visibleStroke
    ? Math.round((visibleStroke.opacity ?? 1) * (visibleStroke.color?.a ?? 1) * 100)
    : 100

  const strokeAlignRaw = String(node.strokeAlign ?? 'INSIDE').toUpperCase()
  const strokePosition: FigumaStrokePosition =
    strokeAlignRaw === 'OUTSIDE' || strokeAlignRaw === '2'
      ? 'outside'
      : strokeAlignRaw === 'CENTER' || strokeAlignRaw === '0'
        ? 'center'
        : 'inside'

  const dash = node.dashPattern ?? []
  const strokeStyle: FigumaStrokeStyle =
    dash.length >= 2 ? (dash[0] <= 2 ? 'dotted' : 'dashed') : 'solid'

  const capRaw = String(node.strokeCap ?? 'NONE').toUpperCase()
  const strokeCap: FigumaStrokeCap =
    capRaw === 'ROUND' || capRaw === '1'
      ? 'round'
      : capRaw === 'SQUARE' || capRaw === '2'
        ? 'square'
        : 'butt'

  const joinRaw = String(node.strokeJoin ?? 'MITER').toUpperCase()
  const strokeJoin: FigumaStrokeJoin =
    joinRaw === 'ROUND' || joinRaw === '2'
      ? 'round'
      : joinRaw === 'BEVEL' || joinRaw === '1'
        ? 'bevel'
        : 'miter'

  const primaryFill = fills.find((f) => f.visible) ?? fills[0]

  const meta: FigumaStyleMeta = {
    fills,
    fillVisible: fills.some((f) => f.visible),
    fillType: primaryFill?.type ?? 'solid',
    fillColor: primaryFill?.color ?? '#D9D9D9',
    fillOpacity: primaryFill?.opacity ?? 100,
    ...(primaryFill?.gradient ? { fillGradient: primaryFill.gradient } : {}),
    strokeVisible: Boolean(visibleStroke && (node.strokeWeight ?? 0) > 0),
    strokeColor: visibleStroke ? figmaColorToHex(visibleStroke.color) : '#000000',
    strokeOpacity,
    strokeWidth: node.strokeWeight ?? 0,
    strokePosition,
    strokeStyle,
    strokeCap,
    strokeJoin,
    blendMode: mapFigmaBlendMode(node.blendMode),
  }

  if (node.rectangleCornerRadiiIndependent) {
    meta.cornerRadiusTopLeft = node.rectangleTopLeftCornerRadius ?? 0
    meta.cornerRadiusTopRight = node.rectangleTopRightCornerRadius ?? 0
    meta.cornerRadiusBottomRight = node.rectangleBottomRightCornerRadius ?? 0
    meta.cornerRadiusBottomLeft = node.rectangleBottomLeftCornerRadius ?? 0
    meta.cornerRadius = meta.cornerRadiusTopLeft
  } else if (typeof node.cornerRadius === 'number' && node.cornerRadius > 0) {
    meta.cornerRadius = node.cornerRadius
  }

  return meta
}

function parseFontWeightFromStyle(style?: string): number {
  const s = (style ?? 'Regular').toLowerCase()
  if (s.includes('thin')) return 100
  if (s.includes('extralight') || s.includes('ultra light')) return 200
  if (s.includes('light')) return 300
  if (s.includes('medium')) return 500
  if (s.includes('semibold') || s.includes('semi bold')) return 600
  if (s.includes('extrabold') || s.includes('ultra bold')) return 800
  if (s.includes('bold')) return 700
  if (s.includes('black') || s.includes('heavy')) return 900
  return 400
}

function mapFigmaTextCase(tc?: string | number): FigumaTextCase {
  const s = String(tc ?? 'ORIGINAL').toUpperCase()
  if (
    s === 'UPPER' ||
    s === 'UPPER_CASE' ||
    s === 'SMALL_CAPS' ||
    s === 'SMALL_CAPS_FORCED' ||
    s === '1' ||
    s === '4' ||
    s === '5'
  ) {
    return 'uppercase'
  }
  if (s === 'LOWER' || s === 'LOWER_CASE' || s === '2') return 'lowercase'
  if (s === 'TITLE' || s === 'TITLE_CASE' || s === '3') return 'title'
  return 'none'
}

function buildVectorSvgDataUrl(
  node: FigmaNodeChange,
  blobs: Array<{ bytes?: Uint8Array }>,
  w: number,
  h: number
): string | null {
  const fillPaths = (node.fillGeometry ?? [])
    .map((ref) => {
      const idx = ref.commandsBlob
      if (idx === undefined || !blobs[idx]?.bytes) return ''
      return decodeFigmaPathBlob(blobs[idx].bytes!)
    })
    .filter(Boolean)

  const strokePaths = (node.strokeGeometry ?? [])
    .map((ref) => {
      const idx = ref.commandsBlob
      if (idx === undefined || !blobs[idx]?.bytes) return ''
      return decodeFigmaPathBlob(blobs[idx].bytes!)
    })
    .filter(Boolean)

  if (fillPaths.length === 0 && strokePaths.length === 0) return null

  const fillPaint = (node.fillPaints ?? []).find((p) => p.visible !== false)
  const fillHex = fillPaint ? figmaColorToHex(fillPaint.color) : 'none'
  const fillOpacity = fillPaint ? (fillPaint.opacity ?? 1) * (fillPaint.color?.a ?? 1) : 1

  const strokePaint = (node.strokePaints ?? []).find((p) => p.visible !== false)
  const strokeHex = strokePaint ? figmaColorToHex(strokePaint.color) : 'none'
  const strokeOpacity = strokePaint
    ? (strokePaint.opacity ?? 1) * (strokePaint.color?.a ?? 1)
    : 1
  const strokeWeight = node.strokeWeight ?? 1

  const pathElements: string[] = []
  for (const d of fillPaths) {
    pathElements.push(
      `<path d="${d}" fill="${fillHex}" fill-opacity="${fillOpacity.toFixed(3)}" />`
    )
  }
  for (const d of strokePaths) {
    pathElements.push(
      `<path d="${d}" fill="none" stroke="${strokeHex}" stroke-opacity="${strokeOpacity.toFixed(3)}" stroke-width="${strokeWeight}" />`
    )
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.max(1, w)}" height="${Math.max(1, h)}" viewBox="0 0 ${Math.max(1, w)} ${Math.max(1, h)}">${pathElements.join('')}</svg>`
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

/**
 * Imports Figma `fig-kiwi` HTML clipboard data into Figuma as native shapes.
 */
export function importFigmaClipboardHtml(
  editor: Editor,
  html: string,
  options?: { point?: VecLike }
): boolean {
  const match = FIGMA_BUFFER_REGEX.exec(html)
  if (!match) return false

  try {
    const rawBytes = base64ToBytes(match[1])
    const decoded = decodeFigKiwiBuffer(rawBytes)
    const nodes = decoded.nodeChanges ?? []
    const blobs = decoded.blobs ?? []
    if (nodes.length === 0) return false

    const nodeMap = new Map<string, FigmaNodeChange>()
    const childrenMap = new Map<string, FigmaNodeChange[]>()

    for (const node of nodes) {
      if (String(node.phase ?? 'CREATED').toUpperCase() === 'REMOVED' || node.phase === 1) {
        continue
      }
      const id = guidKey(node.guid)
      nodeMap.set(id, node)
      const parentId = guidKey(node.parentIndex?.guid)
      const list = childrenMap.get(parentId) ?? []
      list.push(node)
      childrenMap.set(parentId, list)
    }

    for (const list of childrenMap.values()) {
      list.sort((a, b) =>
        (a.parentIndex?.position ?? '').localeCompare(b.parentIndex?.position ?? '')
      )
    }

    // Find top-level pasteable nodes (children of DOCUMENT/CANVAS or nodes whose parent isn't in nodeMap)
    const rootNodes: FigmaNodeChange[] = []
    for (const node of nodeMap.values()) {
      const nType = String(node.type ?? '').toUpperCase()
      if (nType === 'DOCUMENT' || nType === '1' || nType === 'CANVAS' || nType === '2') {
        continue
      }
      const pKey = guidKey(node.parentIndex?.guid)
      const parent = nodeMap.get(pKey)
      const pType = parent ? String(parent.type ?? '').toUpperCase() : ''
      if (!parent || pType === 'DOCUMENT' || pType === '1' || pType === 'CANVAS' || pType === '2') {
        rootNodes.push(node)
      }
    }

    if (rootNodes.length === 0) return false

    // Compute bounding box of rootNodes so we can center them at viewport/cursor
    let minX = Infinity
    let minY = Infinity
    let maxX = -Infinity
    let maxY = -Infinity
    for (const r of rootNodes) {
      const rx = r.transform?.m02 ?? 0
      const ry = r.transform?.m12 ?? 0
      const rw = Math.max(1, r.size?.x ?? 100)
      const rh = Math.max(1, r.size?.y ?? 100)
      minX = Math.min(minX, rx)
      minY = Math.min(minY, ry)
      maxX = Math.max(maxX, rx + rw)
      maxY = Math.max(maxY, ry + rh)
    }

    const targetCenter = options?.point ?? editor.getViewportPageBounds().center
    const rootOffsetX = targetCenter.x - (minX + maxX) / 2
    const rootOffsetY = targetCenter.y - (minY + maxY) / 2

    const pageId = editor.getCurrentPageId()
    const shapesToCreate: TLShapePartial[] = []
    const assetsToCreate: Parameters<Editor['createAssets']>[0] = []
    const rootShapeIds: TLShapeId[] = []

    const convertNode = (
      node: FigmaNodeChange,
      parentId: TLParentId,
      isRoot: boolean
    ): void => {
      const nType = String(node.type ?? 'RECTANGLE').toUpperCase()
      const rawX = (node.transform?.m02 ?? 0) + (isRoot ? rootOffsetX : 0)
      const rawY = (node.transform?.m12 ?? 0) + (isRoot ? rootOffsetY : 0)
      const x = Number.isFinite(rawX) ? rawX : 0
      const y = Number.isFinite(rawY) ? rawY : 0
      const m00 = Number.isFinite(node.transform?.m00) ? (node.transform?.m00 ?? 1) : 1
      const m10 = Number.isFinite(node.transform?.m10) ? (node.transform?.m10 ?? 0) : 0
      const rawRot = Math.atan2(m10, m00)
      const rotation = Number.isFinite(rawRot) ? rawRot : 0
      const rawW = node.size?.x ?? 100
      const rawH = node.size?.y ?? 100
      const w = Math.max(1, Number.isFinite(rawW) ? rawW : 100)
      const h = Math.max(1, Number.isFinite(rawH) ? rawH : 100)
      const rawOpacity = node.opacity ?? 1
      const opacity = Math.max(0, Math.min(1, Number.isFinite(rawOpacity) ? rawOpacity : 1))
      const isHidden = node.visible === false
      const shapeId = createShapeId()
      const figumaStyle = buildStyleMetaFromFigmaNode(node)

      const baseMeta: Partial<JsonObject> = sanitizeJsonValue({
        figuma: figumaStyle as unknown as JsonObject,
        ...(node.name ? { figumaName: node.name } : {}),
        ...(isHidden ? { figumaHidden: true } : {}),
      })

      if (isRoot) {
        rootShapeIds.push(shapeId)
      }

      // Frame / Component / Instance / Section
      if (
        nType === 'FRAME' ||
        nType === '4' ||
        nType === 'SYMBOL' ||
        nType === '15' ||
        nType === 'INSTANCE' ||
        nType === '16' ||
        nType === 'SECTION' ||
        nType === '21'
      ) {
        shapesToCreate.push({
          id: shapeId,
          type: 'frame',
          parentId,
          x,
          y,
          rotation,
          opacity,
          props: {
            w,
            h,
            name: node.name || 'Frame',
          },
          meta: baseMeta,
        } as TLShapePartial<TLFrameShape>)

        const children = childrenMap.get(guidKey(node.guid)) ?? []
        for (const child of children) {
          convertNode(child, shapeId, false)
        }
        return
      }

      // Group
      if (nType === 'GROUP' || nType === '3') {
        shapesToCreate.push({
          id: shapeId,
          type: 'group',
          parentId,
          x,
          y,
          rotation,
          opacity,
          props: {},
          meta: baseMeta,
        })
        const children = childrenMap.get(guidKey(node.guid)) ?? []
        for (const child of children) {
          convertNode(child, shapeId, false)
        }
        return
      }

      // Text
      if (nType === 'TEXT' || nType === '13') {
        const characters = node.textData?.characters ?? ''
        const overrides = node.textData?.styleOverrideTable ?? []
        const styleIds = node.textData?.characterStyleIDs ?? []
        const dominantStyleId = styleIds.find((id) => id > 0)
        const primaryOverride =
          (dominantStyleId !== undefined
            ? overrides.find((o) => o.styleID === dominantStyleId)
            : undefined) ?? overrides[0]

        const fontSize = node.fontSize ?? primaryOverride?.fontSize ?? 16
        const fontName = node.fontName ?? primaryOverride?.fontName
        const fontFamily = fontName?.family
          ? `${fontName.family}, sans-serif`
          : 'Inter, sans-serif'
        const fontWeight = parseFontWeightFromStyle(fontName?.style)
        const alignRaw = String(node.textAlignHorizontal ?? 'LEFT').toUpperCase()
        const textAlign =
          alignRaw === 'CENTER' || alignRaw === '1'
            ? 'middle'
            : alignRaw === 'RIGHT' || alignRaw === '2'
              ? 'end'
              : 'start'

        figumaStyle.fontFamily = fontFamily
        figumaStyle.fontWeight = fontWeight
        figumaStyle.fontSize = fontSize
        const resolvedTextCase = mapFigmaTextCase(
          node.textCase && String(node.textCase).toUpperCase() !== 'ORIGINAL' && node.textCase !== 0
            ? node.textCase
            : primaryOverride?.textCase
        )
        figumaStyle.textCase = resolvedTextCase

        const rawLineHeight = node.lineHeight ?? primaryOverride?.lineHeight
        if (rawLineHeight && rawLineHeight.value > 0) {
          const lhUnits = String(rawLineHeight.units ?? '').toUpperCase()
          if (lhUnits === 'PERCENT' || rawLineHeight.units === 2) {
            figumaStyle.lineHeight = Math.round(rawLineHeight.value)
          } else if (lhUnits === 'PIXELS' || rawLineHeight.units === 1) {
            figumaStyle.lineHeight = Math.round((rawLineHeight.value / Math.max(1, fontSize)) * 100)
          } else {
            figumaStyle.lineHeight =
              rawLineHeight.value < 10
                ? Math.round(rawLineHeight.value * 100)
                : Math.round((rawLineHeight.value / Math.max(1, fontSize)) * 100)
          }
        }

        const rawLetterSpacing = node.letterSpacing ?? primaryOverride?.letterSpacing
        if (rawLetterSpacing && rawLetterSpacing.value !== 0) {
          const lsUnits = String(rawLetterSpacing.units ?? '').toUpperCase()
          if (lsUnits === 'PIXELS' || rawLetterSpacing.units === 1) {
            figumaStyle.letterSpacing =
              Math.round((rawLetterSpacing.value / Math.max(1, fontSize)) * 1000) / 10
          } else {
            figumaStyle.letterSpacing = Math.round(rawLetterSpacing.value * 10) / 10
          }
        }

        if (
          (!node.fillPaints || node.fillPaints.length === 0) &&
          primaryOverride?.fillPaints &&
          primaryOverride.fillPaints.length > 0
        ) {
          const overrideFills = mapFigmaPaintsToFiguma(primaryOverride.fillPaints)
          const primaryFill = overrideFills.find((f) => f.visible) ?? overrideFills[0]
          figumaStyle.fills = overrideFills
          figumaStyle.fillVisible = overrideFills.some((f) => f.visible)
          figumaStyle.fillType = primaryFill?.type ?? 'solid'
          figumaStyle.fillColor = primaryFill?.color ?? figumaStyle.fillColor
          figumaStyle.fillOpacity = primaryFill?.opacity ?? figumaStyle.fillOpacity
          if (primaryFill?.gradient) {
            figumaStyle.fillGradient = primaryFill.gradient
          }
        }

        const textScale = Math.max(0.05, fontSize / 24)
        const displayCharacters =
          resolvedTextCase !== 'none' ? applyTextCase(characters, resolvedTextCase) : characters

        shapesToCreate.push({
          id: shapeId,
          type: 'text',
          parentId,
          x,
          y,
          rotation,
          opacity,
          props: {
            richText: toRichText(displayCharacters),
            font: 'sans',
            size: 'm',
            scale: textScale,
            textAlign,
            autoSize: false,
            w: Math.max(8, w / textScale),
          },
          meta: baseMeta,
        } as TLShapePartial<TLTextShape>)
        return
      }

      // Vector / Boolean Operation -> preserve exact path geometry as SVG image shape
      if (
        nType === 'VECTOR' ||
        nType === '6' ||
        nType === 'BOOLEAN_OPERATION' ||
        nType === '5'
      ) {
        const svgUrl = buildVectorSvgDataUrl(node, blobs, w, h)
        if (svgUrl) {
          const assetId: TLAssetId = AssetRecordType.createId()
          assetsToCreate.push({
            id: assetId,
            type: 'image',
            typeName: 'asset',
            props: {
              name: node.name || 'Vector',
              src: svgUrl,
              w,
              h,
              mimeType: 'image/svg+xml',
              isAnimated: false,
            },
            meta: {},
          })
          shapesToCreate.push({
            id: shapeId,
            type: 'image',
            parentId,
            x,
            y,
            rotation,
            opacity,
            props: {
              assetId,
              w,
              h,
            },
            meta: baseMeta,
          })
          return
        }
      }

      // Geo shapes: Ellipse, Polygon, Star, Line, Rectangle
      let geo: TLGeoShape['props']['geo'] = 'rectangle'
      if (nType === 'ELLIPSE' || nType === '9') {
        geo = 'ellipse'
      } else if (nType === 'STAR' || nType === '7') {
        geo = 'star'
      } else if (nType === 'REGULAR_POLYGON' || nType === '11') {
        geo = (node.count ?? 3) === 3 ? 'triangle' : 'hexagon'
      }

      shapesToCreate.push({
        id: shapeId,
        type: 'geo',
        parentId,
        x,
        y,
        rotation,
        opacity,
        props: {
          geo,
          w,
          h: nType === 'LINE' || nType === '8' ? Math.max(1, node.strokeWeight ?? 2) : h,
          fill: figumaStyle.fillVisible ? 'solid' : 'none',
        },
        meta: baseMeta,
      } as TLShapePartial<TLGeoShape>)
    }

    for (const root of rootNodes) {
      convertNode(root, pageId, true)
    }

    if (shapesToCreate.length === 0) return false

    editor.markHistoryStoppingPoint('paste-figma')
    if (assetsToCreate.length > 0) {
      editor.createAssets(assetsToCreate)
    }
    editor.createShapes(shapesToCreate)
    if (rootShapeIds.length > 0) {
      editor.setSelectedShapes(rootShapeIds)
    }
    editor.setCurrentTool('select')
    return true
  } catch {
    return false
  }
}

// ---------------------------------------------------------------------------
// Figuma -> Figma Clipboard Encoding (Figuma -> fig-kiwi + figmeta HTML)
// ---------------------------------------------------------------------------
function mapFigumaFillsToFigmaPaints(shape: TLShape): Record<string, unknown>[] {
  const style = getResolvedFigumaStyle(shape)
  const paints: Record<string, unknown>[] = []

  for (const layer of style.fills) {
    if (layer.type === 'solid') {
      paints.push({
        type: 'SOLID',
        color: hexToFigmaColor(layer.color, layer.opacity),
        opacity: 1,
        visible: layer.visible,
        blendMode: 'NORMAL',
      })
    } else if (layer.type === 'gradient' && layer.gradient) {
      const rad = ((layer.gradient.angle ?? 180) * Math.PI) / 180
      paints.push({
        type: layer.gradient.type === 'radial' ? 'GRADIENT_RADIAL' : 'GRADIENT_LINEAR',
        opacity: Math.max(0, Math.min(1, layer.opacity / 100)),
        visible: layer.visible,
        blendMode: 'NORMAL',
        transform: {
          m00: Math.cos(rad),
          m01: -Math.sin(rad),
          m02: 0.5,
          m10: Math.sin(rad),
          m11: Math.cos(rad),
          m12: 0.5,
        },
        stops: layer.gradient.stops.map((st) => ({
          position: Math.max(0, Math.min(1, st.position / 100)),
          color: hexToFigmaColor(st.color, st.opacity),
        })),
      })
    }
  }

  return paints
}

function mapFigumaStrokesToFigmaPaints(shape: TLShape): Record<string, unknown>[] {
  const style = getResolvedFigumaStyle(shape)
  if (!style.strokeVisible || style.strokeWidth <= 0) return []
  return [
    {
      type: 'SOLID',
      color: hexToFigmaColor(style.strokeColor, style.strokeOpacity),
      opacity: 1,
      visible: true,
      blendMode: 'NORMAL',
    },
  ]
}

function getShapeDimensions(editor: Editor, shape: TLShape): { w: number; h: number } {
  const props = shape.props as Record<string, unknown>
  if (typeof props.w === 'number' && typeof props.h === 'number') {
    return { w: Math.max(1, props.w), h: Math.max(1, props.h) }
  }
  const bounds = editor.getShapePageBounds(shape.id)
  return {
    w: Math.max(1, bounds?.w ?? 100),
    h: Math.max(1, bounds?.h ?? 100),
  }
}

function extractPlainTextFromShape(editor: Editor, shape: TLShape): string {
  const util = editor.getShapeUtil(shape)
  if (typeof util.getText === 'function') {
    const txt = util.getText(shape)
    if (typeof txt === 'string') return txt
  }
  return ''
}

export function encodeFigumaSelectionToFigKiwi(
  editor: Editor,
  shapeIds: TLShapeId[]
): Uint8Array | null {
  if (shapeIds.length === 0) return null

  const { schemaBytes, codec } = getEncoderCodec()
  const encoder = codec as { encodeMessage: (msg: Record<string, unknown>) => Uint8Array }

  let nextLocalId = 10
  const nodeChanges: Record<string, unknown>[] = []

  // Required DOCUMENT + CANVAS wrapper nodes for Figma paste
  const docGuid = { sessionID: 0, localID: 0 }
  const canvasGuid = { sessionID: 0, localID: 1 }

  nodeChanges.push({
    guid: docGuid,
    phase: 'CREATED',
    type: 'DOCUMENT',
    name: 'Document',
    visible: true,
    opacity: 1,
  })

  nodeChanges.push({
    guid: canvasGuid,
    phase: 'CREATED',
    parentIndex: { guid: docGuid, position: '!' },
    type: 'CANVAS',
    name: editor.getCurrentPage().name || 'Page 1',
    visible: true,
    opacity: 1,
  })

  const appendShapeTree = (
    shape: TLShape,
    parentGuid: { sessionID: number; localID: number },
    orderIndex: number
  ) => {
    const guid = { sessionID: 1, localID: nextLocalId++ }
    const position = String.fromCharCode(33 + (orderIndex % 90))
    const style = getResolvedFigumaStyle(shape)
    const { w, h } = getShapeDimensions(editor, shape)
    const cos = Math.cos(shape.rotation)
    const sin = Math.sin(shape.rotation)
    const metaName = (shape.meta as Record<string, unknown> | undefined)?.figumaName
    const isHidden = Boolean((shape.meta as Record<string, unknown> | undefined)?.figumaHidden)

    let figmaType = 'RECTANGLE'
    if (shape.type === 'frame') {
      figmaType = 'FRAME'
    } else if (shape.type === 'group') {
      figmaType = 'GROUP'
    } else if (shape.type === 'text') {
      figmaType = 'TEXT'
    } else if (shape.type === 'line') {
      figmaType = 'LINE'
    } else if (shape.type === 'geo') {
      const geo = (shape as TLGeoShape).props.geo
      if (geo === 'ellipse') figmaType = 'ELLIPSE'
      else if (geo === 'star') figmaType = 'STAR'
      else if (geo === 'triangle' || geo === 'hexagon' || geo === 'pentagon') {
        figmaType = 'REGULAR_POLYGON'
      } else {
        figmaType = style.cornerRadius > 0 ? 'ROUNDED_RECTANGLE' : 'RECTANGLE'
      }
    }

    const name =
      typeof metaName === 'string' && metaName.trim()
        ? metaName.trim()
        : shape.type === 'frame'
          ? (shape as TLFrameShape).props.name || 'Frame'
          : shape.type === 'text'
            ? extractPlainTextFromShape(editor, shape).slice(0, 32) || 'Text'
            : figmaType.charAt(0) + figmaType.slice(1).toLowerCase()

    const node: Record<string, unknown> = {
      guid,
      phase: 'CREATED',
      parentIndex: { guid: parentGuid, position },
      type: figmaType,
      name,
      visible: !isHidden,
      opacity: shape.opacity,
      blendMode: mapFigumaBlendModeToFigma(style.blendMode),
      size: { x: w, y: h },
      transform: {
        m00: cos,
        m01: -sin,
        m02: shape.x,
        m10: sin,
        m11: cos,
        m12: shape.y,
      },
      fillPaints: mapFigumaFillsToFigmaPaints(shape),
      strokePaints: mapFigumaStrokesToFigmaPaints(shape),
      strokeWeight: style.strokeVisible ? style.strokeWidth : 0,
      strokeAlign:
        style.strokePosition === 'outside'
          ? 'OUTSIDE'
          : style.strokePosition === 'center'
            ? 'CENTER'
            : 'INSIDE',
      strokeCap:
        style.strokeCap === 'round'
          ? 'ROUND'
          : style.strokeCap === 'square'
            ? 'SQUARE'
            : 'NONE',
      strokeJoin:
        style.strokeJoin === 'round'
          ? 'ROUND'
          : style.strokeJoin === 'bevel'
            ? 'BEVEL'
            : 'MITER',
    }

    if (style.strokeStyle === 'dashed') {
      node.dashPattern = [style.strokeDashLength || 8, style.strokeDashGap || 6]
    } else if (style.strokeStyle === 'dotted') {
      node.dashPattern = [2, style.strokeDashGap || 4]
    }

    if (shape.type === 'frame') {
      node.clipsContent = true
    }

    const hasIndependentRadii =
      style.cornerRadiusTopLeft !== undefined ||
      style.cornerRadiusTopRight !== undefined ||
      style.cornerRadiusBottomRight !== undefined ||
      style.cornerRadiusBottomLeft !== undefined

    if (hasIndependentRadii) {
      node.rectangleCornerRadiiIndependent = true
      node.rectangleTopLeftCornerRadius = style.cornerRadiusTopLeft ?? style.cornerRadius ?? 0
      node.rectangleTopRightCornerRadius = style.cornerRadiusTopRight ?? style.cornerRadius ?? 0
      node.rectangleBottomRightCornerRadius =
        style.cornerRadiusBottomRight ?? style.cornerRadius ?? 0
      node.rectangleBottomLeftCornerRadius =
        style.cornerRadiusBottomLeft ?? style.cornerRadius ?? 0
      node.cornerRadius = style.cornerRadius ?? 0
    } else if (style.cornerRadius > 0) {
      node.cornerRadius = style.cornerRadius
    }

    if (shape.type === 'text') {
      const characters = extractPlainTextFromShape(editor, shape)
      const textProps = (shape as TLTextShape).props
      const align =
        textProps.textAlign === 'middle'
          ? 'CENTER'
          : textProps.textAlign === 'end'
            ? 'RIGHT'
            : 'LEFT'
      const rawFamily = (style.fontFamily || 'Inter').split(',')[0].replace(/['"]/g, '').trim()

      node.textData = { characters }
      node.fontSize = style.fontSize || 16
      node.fontName = {
        family: rawFamily || 'Inter',
        style: style.fontWeight >= 700 ? 'Bold' : style.fontWeight >= 600 ? 'SemiBold' : style.fontWeight >= 500 ? 'Medium' : 'Regular',
        postscript: '',
      }
      node.textAlignHorizontal = align
      node.textCase =
        style.textCase === 'uppercase'
          ? 'UPPER'
          : style.textCase === 'lowercase'
            ? 'LOWER'
            : style.textCase === 'title'
              ? 'TITLE'
              : 'ORIGINAL'
      if (style.letterSpacing) {
        node.letterSpacing = { value: style.letterSpacing, units: 'PERCENT' }
      }
      if (style.lineHeight) {
        node.lineHeight = { value: style.lineHeight, units: 'PERCENT' }
      }
    }

    nodeChanges.push(node)

    const childIds = editor.getSortedChildIdsForParent(shape.id)
    childIds.forEach((cid, cIdx) => {
      const child = editor.getShape(cid)
      if (child) {
        appendShapeTree(child, guid, cIdx)
      }
    })
  }

  shapeIds.forEach((id, idx) => {
    const shape = editor.getShape(id)
    if (shape) {
      appendShapeTree(shape, canvasGuid, idx)
    }
  })

  const messageBytes = encoder.encodeMessage({
    type: 'NODE_CHANGES',
    sessionID: 1,
    ackID: 0,
    nodeChanges,
    blobs: [],
  })

  const compressedSchema = deflateSync(schemaBytes)
  const compressedMessage = deflateSync(messageBytes)

  const totalLen = 8 + 4 + 4 + compressedSchema.length + 4 + compressedMessage.length
  const out = new Uint8Array(totalLen)

  // Magic "fig-kiwi" + version 15
  const magic = 'fig-kiwi'
  for (let i = 0; i < 8; i++) {
    out[i] = magic.charCodeAt(i)
  }
  writeUint32LE(out, 8, 15)

  let offset = 12
  writeUint32LE(out, offset, compressedSchema.length)
  offset += 4
  out.set(compressedSchema, offset)
  offset += compressedSchema.length

  writeUint32LE(out, offset, compressedMessage.length)
  offset += 4
  out.set(compressedMessage, offset)

  return out
}

export function buildFigmaClipboardHtml(editor: Editor, shapeIds: TLShapeId[]): string | null {
  const kiwiBytes = encodeFigumaSelectionToFigKiwi(editor, shapeIds)
  if (!kiwiBytes) return null

  const metaJson = JSON.stringify({
    fileKey: 'figuma',
    pasteID: Math.floor(Math.random() * 1_000_000_000),
    dataType: 'scene',
  })
  const metaB64 = bytesToBase64(new TextEncoder().encode(metaJson))
  const figmaB64 = bytesToBase64(kiwiBytes)

  return `<meta charset="utf-8"><span data-metadata="<!--(figmeta)${metaB64}(/figmeta)-->"></span><span data-buffer="<!--(figma)${figmaB64}(/figma)-->"></span><span style="white-space:pre-wrap;"></span>`
}
