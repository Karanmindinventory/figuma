import {
  getStrokeDashArray,
  getSvgLinearGradientCoords,
  type FigumaGradient,
  type FigumaStyleMeta,
} from './figumaStyle'

function parseSvgLength(value: string | null): number | null {
  if (!value) return null
  const trimmed = value.trim()
  if (!trimmed || trimmed.endsWith('%')) return null
  const match = /^([0-9]*\.?[0-9]+)\s*(px|pt|pc|mm|cm|in|em|rem)?$/i.exec(trimmed)
  if (!match) return null
  const num = Number(match[1])
  if (!Number.isFinite(num) || num <= 0) return null
  const unit = (match[2] || 'px').toLowerCase()
  switch (unit) {
    case 'pt':
      return num * (96 / 72)
    case 'pc':
      return num * 16
    case 'in':
      return num * 96
    case 'cm':
      return num * (96 / 2.54)
    case 'mm':
      return num * (96 / 25.4)
    case 'em':
    case 'rem':
      return num * 16
    default:
      return num
  }
}

function parseViewBox(value: string | null): { w: number; h: number } | null {
  if (!value) return null
  const parts = value
    .trim()
    .split(/[\s,]+/)
    .map(Number)
  if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n))) return null
  const w = parts[2]
  const h = parts[3]
  if (w <= 0 || h <= 0) return null
  return { w, h }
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

/**
 * Extracts and validates an `<svg>...</svg>` fragment from pasted text or HTML.
 */
export function extractSvgFromText(raw: string): string | null {
  if (!raw) return null
  const trimmed = raw.trim()
  if (!trimmed) return null

  const match = /<svg\b[\s\S]*<\/svg>/i.exec(trimmed)
  if (!match) return null

  const candidate = match[0]
  try {
    const parser = new DOMParser()
    const doc = parser.parseFromString(candidate, 'image/svg+xml')
    if (doc.querySelector('parsererror')) return null
    const root = doc.documentElement
    if (!root || root.localName.toLowerCase() !== 'svg') return null
    return candidate
  } catch {
    return null
  }
}

/**
 * Normalizes an SVG string (ensuring xmlns and explicit intrinsic dimensions)
 * and encodes it as a base64 `image/svg+xml` data URL.
 */
export function prepareSvgAsset(svgText: string): {
  dataUrl: string
  w: number
  h: number
} {
  const parser = new DOMParser()
  const doc = parser.parseFromString(svgText, 'image/svg+xml')
  const svgEl = doc.documentElement
  if (!svgEl || svgEl.localName.toLowerCase() !== 'svg' || doc.querySelector('parsererror')) {
    throw new Error('Invalid SVG markup')
  }

  if (!svgEl.getAttribute('xmlns')) {
    svgEl.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
  }

  const rawW = parseSvgLength(svgEl.getAttribute('width'))
  const rawH = parseSvgLength(svgEl.getAttribute('height'))
  const vb = parseViewBox(svgEl.getAttribute('viewBox'))

  let w = rawW ?? 0
  let h = rawH ?? 0

  if (w > 0 && h <= 0) {
    h = vb ? w * (vb.h / vb.w) : w
  } else if (h > 0 && w <= 0) {
    w = vb ? h * (vb.w / vb.h) : h
  } else if (w <= 0 && h <= 0) {
    if (vb) {
      w = vb.w
      h = vb.h
    } else {
      w = 240
      h = 240
    }
  }

  w = Math.max(1, Math.round(w))
  h = Math.max(1, Math.round(h))

  if (!rawW) svgEl.setAttribute('width', String(w))
  if (!rawH) svgEl.setAttribute('height', String(h))
  if (!svgEl.getAttribute('viewBox')) {
    svgEl.setAttribute('viewBox', `0 0 ${w} ${h}`)
  }

  const serialized = new XMLSerializer().serializeToString(svgEl)
  const dataUrl = `data:image/svg+xml;base64,${utf8ToBase64(serialized)}`
  return { dataUrl, w, h }
}

export function isSvgImageSource(
  src: string | null | undefined,
  mimeType?: string | null,
  name?: string | null
): boolean {
  if (mimeType === 'image/svg+xml') return true
  if (name && /\.svg$/i.test(name.trim())) return true
  if (!src) return false
  return src.startsWith('data:image/svg+xml') || /\.svg(\?|#|$)/i.test(src)
}

const svgTextCache = new Map<string, string>()

export function getCachedSvgText(src: string): string | null {
  const fromDataUrl = decodeSvgDataUrl(src)
  if (fromDataUrl) return fromDataUrl
  return svgTextCache.get(src) ?? null
}

export async function loadSvgTextFromSrc(src: string): Promise<string | null> {
  const cached = getCachedSvgText(src)
  if (cached) return cached
  try {
    const res = await fetch(src)
    if (!res.ok) return null
    const text = await res.text()
    const extracted = extractSvgFromText(text) ?? text
    svgTextCache.set(src, extracted)
    return extracted
  } catch {
    return null
  }
}

function decodeSvgDataUrl(dataUrl: string): string | null {
  if (!dataUrl.startsWith('data:image/svg+xml')) return null
  const commaIdx = dataUrl.indexOf(',')
  if (commaIdx < 0) return null
  const header = dataUrl.slice(0, commaIdx)
  const body = dataUrl.slice(commaIdx + 1)
  try {
    if (header.includes(';base64')) {
      const bin = atob(body)
      const bytes = new Uint8Array(bin.length)
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
      return new TextDecoder().decode(bytes)
    }
    return decodeURIComponent(body)
  } catch {
    return null
  }
}

function appendSvgGradientDef(
  doc: Document,
  defs: Element,
  gradId: string,
  grad: FigumaGradient
): void {
  const svgNs = 'http://www.w3.org/2000/svg'
  const sorted = [...grad.stops].sort((a, b) => a.position - b.position)
  const el = doc.createElementNS(
    svgNs,
    grad.type === 'radial' ? 'radialGradient' : 'linearGradient'
  )
  el.setAttribute('id', gradId)
  if (grad.type === 'radial') {
    el.setAttribute('cx', '50%')
    el.setAttribute('cy', '50%')
    el.setAttribute('r', '50%')
  } else {
    const coords = getSvgLinearGradientCoords(grad.angle)
    el.setAttribute('x1', coords.x1)
    el.setAttribute('y1', coords.y1)
    el.setAttribute('x2', coords.x2)
    el.setAttribute('y2', coords.y2)
  }
  for (const s of sorted) {
    const stop = doc.createElementNS(svgNs, 'stop')
    stop.setAttribute('offset', `${s.position}%`)
    stop.setAttribute('stop-color', s.color)
    stop.setAttribute('stop-opacity', String(s.opacity / 100))
    el.appendChild(stop)
  }
  defs.appendChild(el)
}

export function applyFigumaStyleToSvgMarkup(
  rawSvg: string,
  style: Required<FigumaStyleMeta>,
  inlineRender = false
): string | null {
  const hasStroke = style.strokeVisible && style.strokeWidth > 0
  const topFill = style.fills.find((f) => f.visible)
  if (!hasStroke && !topFill) return null

  const parser = new DOMParser()
  const doc = parser.parseFromString(rawSvg, 'image/svg+xml')
  const svgEl = doc.documentElement
  if (!svgEl || svgEl.localName.toLowerCase() !== 'svg' || doc.querySelector('parsererror')) {
    return null
  }

  const svgNs = 'http://www.w3.org/2000/svg'
  let defs = svgEl.querySelector('defs')
  if (!defs) {
    defs = doc.createElementNS(svgNs, 'defs')
    svgEl.insertBefore(defs, svgEl.firstChild)
  }

  let fillPaint: string | null = null
  let fillOpacity: number | null = null
  if (topFill) {
    if (topFill.type === 'gradient' && topFill.gradient) {
      const gradId = 'figuma-svg-fill-grad'
      appendSvgGradientDef(doc, defs, gradId, topFill.gradient)
      fillPaint = `url(#${gradId})`
    } else if (topFill.type === 'solid') {
      fillPaint = topFill.color
    }
    fillOpacity = topFill.opacity / 100
  }

  let strokePaint: string | null = null
  if (hasStroke) {
    if (style.strokeType === 'gradient' && style.strokeGradient) {
      const gradId = 'figuma-svg-stroke-grad'
      appendSvgGradientDef(doc, defs, gradId, style.strokeGradient)
      strokePaint = `url(#${gradId})`
    } else {
      strokePaint = style.strokeColor
    }
  }

  const dashArray = hasStroke
    ? getStrokeDashArray(
        style.strokeStyle,
        style.strokeWidth,
        style.strokeDashLength,
        style.strokeDashGap
      )
    : undefined
  const lineCap = style.strokeStyle === 'dotted' ? 'round' : style.strokeCap
  const vectorNodes = svgEl.querySelectorAll(
    'path, rect, circle, ellipse, polygon, polyline, line'
  )

  vectorNodes.forEach((node) => {
    const htmlStyle = (node as unknown as SVGElement).style
    if (fillPaint !== null) {
      if (htmlStyle) {
        htmlStyle.removeProperty('fill')
        htmlStyle.removeProperty('fill-opacity')
      }
      node.setAttribute('fill', fillPaint)
      if (fillOpacity !== null) node.setAttribute('fill-opacity', String(fillOpacity))
    }
    if (hasStroke && strokePaint) {
      if (htmlStyle) {
        htmlStyle.removeProperty('stroke')
        htmlStyle.removeProperty('stroke-width')
        htmlStyle.removeProperty('stroke-opacity')
        htmlStyle.removeProperty('stroke-linejoin')
        htmlStyle.removeProperty('stroke-linecap')
        htmlStyle.removeProperty('stroke-dasharray')
        htmlStyle.removeProperty('paint-order')
      }
      node.setAttribute('stroke', strokePaint)
      node.setAttribute('stroke-opacity', String(style.strokeOpacity / 100))
      node.setAttribute(
        'stroke-width',
        String(style.strokePosition === 'center' ? style.strokeWidth : style.strokeWidth * 2)
      )
      node.setAttribute('stroke-linejoin', style.strokeJoin)
      node.setAttribute('stroke-linecap', lineCap)
      if (dashArray) {
        node.setAttribute('stroke-dasharray', dashArray)
      } else {
        node.removeAttribute('stroke-dasharray')
      }
      if (style.strokePosition === 'outside') {
        node.setAttribute('paint-order', 'stroke fill')
      } else {
        node.removeAttribute('paint-order')
      }
    }
  })

  svgEl.setAttribute('overflow', 'visible')
  if (inlineRender) {
    svgEl.setAttribute('width', '100%')
    svgEl.setAttribute('height', '100%')
    svgEl.setAttribute('preserveAspectRatio', 'none')
  }
  return new XMLSerializer().serializeToString(svgEl)
}

export function applyFigumaStyleToSvgDataUrl(
  rawOrDataUrl: string,
  style: Required<FigumaStyleMeta>
): string {
  const rawSvg = rawOrDataUrl.startsWith('data:image/svg+xml')
    ? decodeSvgDataUrl(rawOrDataUrl)
    : rawOrDataUrl
  if (!rawSvg) return rawOrDataUrl
  const updated = applyFigumaStyleToSvgMarkup(rawSvg, style, false)
  if (!updated) return rawOrDataUrl
  return `data:image/svg+xml;base64,${utf8ToBase64(updated)}`
}

export function getInlineSvgExportData(
  rawSvg: string,
  style: Required<FigumaStyleMeta>,
  idPrefix: string,
  fallbackW: number,
  fallbackH: number
): { viewBox: string; innerMarkup: string } | null {
  const styled = applyFigumaStyleToSvgMarkup(rawSvg, style, false) ?? rawSvg
  const parser = new DOMParser()
  const doc = parser.parseFromString(styled, 'image/svg+xml')
  const svgEl = doc.documentElement
  if (!svgEl || svgEl.localName.toLowerCase() !== 'svg' || doc.querySelector('parsererror')) {
    return null
  }

  // Namespace internal IDs so multiple inlined SVGs in one export never collide
  const idMap = new Map<string, string>()
  svgEl.querySelectorAll('[id]').forEach((el) => {
    const oldId = el.getAttribute('id')
    if (!oldId) return
    const newId = `${idPrefix}-${oldId}`
    idMap.set(oldId, newId)
    el.setAttribute('id', newId)
  })
  if (idMap.size > 0) {
    const allEls = [svgEl, ...Array.from(svgEl.querySelectorAll('*'))]
    for (const el of allEls) {
      for (const attr of Array.from(el.attributes)) {
        let val = attr.value
        let changed = false
        for (const [oldId, newId] of idMap) {
          const escaped = oldId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
          const urlRe = new RegExp(`url\\(\\s*#${escaped}\\s*\\)`, 'g')
          if (urlRe.test(val)) {
            val = val.replace(urlRe, `url(#${newId})`)
            changed = true
          }
          if ((attr.name === 'href' || attr.name === 'xlink:href') && val === `#${oldId}`) {
            val = `#${newId}`
            changed = true
          }
        }
        if (changed) {
          el.setAttribute(attr.name, val)
        }
      }
    }
  }

  let viewBox = svgEl.getAttribute('viewBox')
  if (!viewBox) {
    const rw = parseSvgLength(svgEl.getAttribute('width')) ?? Math.max(1, fallbackW)
    const rh = parseSvgLength(svgEl.getAttribute('height')) ?? Math.max(1, fallbackH)
    viewBox = `0 0 ${rw} ${rh}`
  }

  const serializer = new XMLSerializer()
  const innerMarkup = Array.from(svgEl.childNodes)
    .map((node) => serializer.serializeToString(node))
    .join('')

  return { viewBox, innerMarkup }
}

