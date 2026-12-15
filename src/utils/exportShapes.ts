import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import {
  type Box,
  type Editor,
  type TLFrameShape,
  type TLImageShape,
  type TLShape,
  type TLShapeId,
} from 'tldraw'
import { FrameSvgContent } from '../shapes/GeoShapeViews'
import { setPreferRichTextForeignObjectExport } from '../shapes/SmartSnapShapeUtils'
import {
  buildRoundedRectPath,
  getClampedCornerRadii,
  getResolvedFigumaStyle,
} from './figumaStyle'
import { readBlobAsDataUrl } from './imageClipboard'

export type ExportFormat = 'png' | 'jpeg' | 'svg'

export interface ExportOptions {
  format: ExportFormat
  scale: number
  background: boolean
}

interface PageBackgroundMeta {
  color?: string
  opacity?: number
  visible?: boolean
}

function sanitizeFilename(name: string): string {
  const cleaned = name
    .trim()
    .replace(/[\\/:*?"<>|]+/g, '-')
    .replace(/\s+/g, '-')
    .replace(/^-+|-+$/g, '')
  return cleaned || 'figuma-export'
}

export function getExportBaseName(editor: Editor, shapes: TLShape[]): string {
  if (shapes.length === 1) {
    const shape = shapes[0]
    const metaName = (shape.meta as Record<string, unknown> | undefined)?.figumaName
    if (typeof metaName === 'string' && metaName.trim()) {
      return sanitizeFilename(metaName)
    }
    if (shape.type === 'frame') {
      const frameName = (shape.props as { name?: string }).name
      if (frameName && frameName.trim()) {
        return sanitizeFilename(frameName)
      }
    }
    if (shape.type === 'image') {
      const assetId = (shape as TLImageShape).props.assetId
      if (assetId) {
        const asset = editor.getAsset(assetId)
        const assetName = asset && 'name' in asset.props ? asset.props.name : null
        if (typeof assetName === 'string' && assetName.trim()) {
          return sanitizeFilename(assetName.replace(/\.[a-z0-9]{2,5}$/i, ''))
        }
      }
    }
    return sanitizeFilename(shape.type)
  }

  if (shapes.length > 1) {
    return 'figuma-selection'
  }

  const pageName = editor.getCurrentPage().name
  return sanitizeFilename(pageName || 'figuma-page')
}

export function getExportTargetIds(editor: Editor, selectedShapes: TLShape[]): TLShapeId[] {
  if (selectedShapes.length > 0) {
    const visible = selectedShapes.filter(
      (s) => !(s.meta as Record<string, unknown> | undefined)?.figumaHidden
    )
    return (visible.length > 0 ? visible : selectedShapes).map((s) => s.id)
  }
  return editor
    .getCurrentPageShapesSorted()
    .filter((s) => !(s.meta as Record<string, unknown> | undefined)?.figumaHidden)
    .map((s) => s.id)
}

function resolveFrameExportTargets(
  editor: Editor,
  ids: TLShapeId[]
): { exportIds: TLShapeId[]; bounds?: Box } {
  const pageId = editor.getCurrentPageId()

  if (ids.length === 1) {
    const shape = editor.getShape(ids[0])
    if (!shape || !editor.isShapeFrameLike(shape)) return { exportIds: ids }

    const frameBounds = editor.getShapeMaskedPageBounds(shape.id)
    if (!frameBounds) return { exportIds: ids }

    const overlappingTopLevelIds: TLShapeId[] = []
    for (const candidate of editor.getCurrentPageShapesSorted()) {
      if (candidate.id === shape.id) continue
      if (candidate.parentId !== pageId) continue
      if (editor.isShapeFrameLike(candidate)) continue
      if ((candidate.meta as Record<string, unknown> | undefined)?.figumaHidden) continue
      const candidateBounds = editor.getShapeMaskedPageBounds(candidate.id)
      if (candidateBounds && frameBounds.collides(candidateBounds)) {
        overlappingTopLevelIds.push(candidate.id)
      }
    }

    if (overlappingTopLevelIds.length === 0) {
      return { exportIds: ids, bounds: frameBounds }
    }
    return {
      exportIds: [shape.id, ...overlappingTopLevelIds],
      bounds: frameBounds,
    }
  }

  // When exporting multiple shapes or the whole page and there is a single top-level frame
  // whose bounds collide with every exported shape (e.g. rotated labels near its edges),
  // crop to that frame's exact bounds instead of expanding to rotated bounding-box overhang.
  const targetShapes = ids
    .map((id) => editor.getShape(id))
    .filter((s): s is TLShape => Boolean(s))
  const topFrames = targetShapes.filter(
    (s) => s.parentId === pageId && editor.isShapeFrameLike(s)
  )
  if (topFrames.length === 1) {
    const frameBounds = editor.getShapeMaskedPageBounds(topFrames[0].id)
    if (frameBounds) {
      const allOverlapFrame = targetShapes.every((s) => {
        if (s.id === topFrames[0].id) return true
        const b = editor.getShapeMaskedPageBounds(s.id)
        return Boolean(b && frameBounds.collides(b))
      })
      if (allOverlapFrame) {
        return { exportIds: ids, bounds: frameBounds }
      }
    }
  }

  return { exportIds: ids }
}

function applyGradientTextToForeignObjects(svgEl: SVGSVGElement): void {
  const foreignObjects = Array.from(svgEl.querySelectorAll('foreignObject[data-figuma-text-gradient]'))
  for (const fo of foreignObjects) {
    const grad = fo.getAttribute('data-figuma-text-gradient')
    fo.removeAttribute('data-figuma-text-gradient')
    if (!grad) continue
    const target =
      fo.querySelector('[data-figuma-gradient-target]') ?? fo.querySelector('.tl-rich-text')
    if (!target || !('style' in target)) continue
    const style = (target as HTMLElement).style
    style.backgroundImage = grad
    style.setProperty('-webkit-background-clip', 'text')
    style.backgroundClip = 'text'
    style.setProperty('-webkit-text-fill-color', 'transparent')
    style.color = 'transparent'
  }
}

const fontDataUrlCache = new Map<string, string>()
const stylesheetTextCache = new Map<string, string>()

function collectSvgFontFamilies(svgEl: SVGSVGElement): Set<string> {
  const families = new Set<string>()
  const addFamilyList = (raw: string | null | undefined) => {
    if (!raw) return
    for (const part of raw.split(',')) {
      const cleaned = part.replace(/['"]/g, '').trim().toLowerCase()
      if (cleaned) families.add(cleaned)
    }
  }
  svgEl.querySelectorAll('text, tspan, [font-family]').forEach((el) => {
    addFamilyList(el.getAttribute('font-family'))
    const styleAttr = el.getAttribute('style')
    if (styleAttr) {
      const m = /font-family\s*:\s*([^;]+)/i.exec(styleAttr)
      if (m) addFamilyList(m[1])
    }
  })
  return families
}

async function fetchFontDataUrl(url: string): Promise<string | null> {
  const cached = fontDataUrlCache.get(url)
  if (cached) return cached
  try {
    const res = await fetch(url)
    if (!res.ok) return null
    const blob = await res.blob()
    const dataUrl = await readBlobAsDataUrl(blob)
    fontDataUrlCache.set(url, dataUrl)
    return dataUrl
  } catch {
    return null
  }
}

async function inlineCssUrls(cssText: string, baseHref?: string): Promise<string> {
  const urlRegex = /url\(\s*['"]?([^'")]+)['"]?\s*\)/g
  const matches = Array.from(cssText.matchAll(urlRegex))
  if (matches.length === 0) return cssText

  let result = cssText
  for (const match of matches) {
    const rawUrl = match[1]
    if (!rawUrl || rawUrl.startsWith('data:')) continue
    let resolvedUrl = rawUrl
    try {
      resolvedUrl = baseHref ? new URL(rawUrl, baseHref).href : new URL(rawUrl, window.location.href).href
    } catch {
      // keep rawUrl
    }
    const dataUrl = await fetchFontDataUrl(resolvedUrl)
    if (dataUrl) {
      result = result.replace(match[0], `url("${dataUrl}")`)
    }
  }
  return result
}

async function embedFontsInSvg(svgEl: SVGSVGElement): Promise<void> {
  const usedFamilies = collectSvgFontFamilies(svgEl)
  if (usedFamilies.size === 0) return

  const fontFaceRules: { cssText: string; baseHref?: string }[] = []

  for (const sheet of Array.from(document.styleSheets)) {
    const href = sheet.href ?? undefined
    try {
      const rules = sheet.cssRules
      for (const rule of Array.from(rules)) {
        if (rule instanceof CSSFontFaceRule) {
          fontFaceRules.push({ cssText: rule.cssText, baseHref: href })
        }
      }
      continue
    } catch {
      // Cross-origin stylesheet without CORS attribute; fetch its CSS text below
    }

    if (href && (href.startsWith('http://') || href.startsWith('https://'))) {
      try {
        let text = stylesheetTextCache.get(href)
        if (text === undefined) {
          const res = await fetch(href)
          if (!res.ok) continue
          text = await res.text()
          stylesheetTextCache.set(href, text)
        }
        const blockMatches = text.match(/@font-face\s*\{[^}]*\}/gi) ?? []
        for (const block of blockMatches) {
          fontFaceRules.push({ cssText: block, baseHref: href })
        }
      } catch {
        // Ignore unreachable external stylesheets
      }
    }
  }

  const matchingRules = fontFaceRules.filter(({ cssText }) => {
    const m = /font-family\s*:\s*(['"]?)([^;'"]+)\1/i.exec(cssText)
    if (!m) return false
    return usedFamilies.has(m[2].trim().toLowerCase())
  })

  if (matchingRules.length === 0) return

  const inlinedBlocks = await Promise.all(
    matchingRules.map(({ cssText, baseHref }) => inlineCssUrls(cssText, baseHref))
  )

  const styleEl = svgEl.ownerDocument.createElementNS('http://www.w3.org/2000/svg', 'style')
  styleEl.textContent = inlinedBlocks.join('\n')
  svgEl.insertBefore(styleEl, svgEl.firstChild)
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.style.display = 'none'
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

async function inlineSvgImages(svgEl: SVGSVGElement): Promise<void> {
  const svgImages = Array.from(svgEl.querySelectorAll('image'))
  const htmlImages = Array.from(svgEl.querySelectorAll('img'))

  await Promise.all([
    ...svgImages.map(async (imgEl) => {
      const href =
        imgEl.getAttribute('href') ||
        imgEl.getAttributeNS('http://www.w3.org/1999/xlink', 'href')
      if (!href || href.startsWith('data:')) return
      try {
        const response = await fetch(href)
        if (!response.ok) return
        const blob = await response.blob()
        const dataUrl = await readBlobAsDataUrl(blob)
        imgEl.setAttribute('href', dataUrl)
        imgEl.removeAttributeNS('http://www.w3.org/1999/xlink', 'href')
      } catch {
        // Keep original href if fetch fails (e.g. blocked by CORS)
      }
    }),
    ...htmlImages.map(async (imgEl) => {
      const src = imgEl.getAttribute('src')
      if (!src || src.startsWith('data:')) return
      try {
        const response = await fetch(src)
        if (!response.ok) return
        const blob = await response.blob()
        const dataUrl = await readBlobAsDataUrl(blob)
        imgEl.setAttribute('src', dataUrl)
      } catch {
        // Keep original src if fetch fails (e.g. blocked by CORS)
      }
    }),
  ])
}

function loadImageNaturalSize(src: string): Promise<{ width: number; height: number } | null> {
  return new Promise((resolve) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => {
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        resolve({ width: img.naturalWidth, height: img.naturalHeight })
      } else {
        resolve(null)
      }
    }
    img.onerror = () => resolve(null)
    img.src = src
  })
}

async function resolveFigumaExportImages(svgEl: SVGSVGElement): Promise<void> {
  const images = Array.from(svgEl.querySelectorAll('image[data-figuma-fit]'))
  if (images.length === 0) return

  const doc = svgEl.ownerDocument
  const svgNs = 'http://www.w3.org/2000/svg'

  await Promise.all(
    images.map(async (imgEl, idx) => {
      const fit = imgEl.getAttribute('data-figuma-fit') || 'cover'
      const offsetX = Number(imgEl.getAttribute('data-figuma-offset-x') ?? 50)
      const offsetY = Number(imgEl.getAttribute('data-figuma-offset-y') ?? 50)
      const scale = Number(imgEl.getAttribute('data-figuma-scale') ?? 100)
      const w = Number(imgEl.getAttribute('data-figuma-w') ?? imgEl.getAttribute('width') ?? 0)
      const h = Number(imgEl.getAttribute('data-figuma-h') ?? imgEl.getAttribute('height') ?? 0)

      imgEl.removeAttribute('data-figuma-fit')
      imgEl.removeAttribute('data-figuma-offset-x')
      imgEl.removeAttribute('data-figuma-offset-y')
      imgEl.removeAttribute('data-figuma-scale')
      imgEl.removeAttribute('data-figuma-w')
      imgEl.removeAttribute('data-figuma-h')

      const href =
        imgEl.getAttribute('href') ||
        imgEl.getAttributeNS('http://www.w3.org/1999/xlink', 'href')
      if (!href || w <= 0 || h <= 0) return

      const natural = await loadImageNaturalSize(href)
      if (!natural) return
      const { width: natW, height: natH } = natural

      if (fit === 'tile') {
        const patId = `figuma-tile-pat-${idx}-${Math.random().toString(36).slice(2, 7)}`
        let defs = svgEl.querySelector('defs')
        if (!defs) {
          defs = doc.createElementNS(svgNs, 'defs')
          svgEl.insertBefore(defs, svgEl.firstChild)
        }
        const pattern = doc.createElementNS(svgNs, 'pattern')
        pattern.setAttribute('id', patId)
        pattern.setAttribute('patternUnits', 'userSpaceOnUse')
        pattern.setAttribute('x', String((w - natW) * 0.5))
        pattern.setAttribute('y', String((h - natH) * 0.5))
        pattern.setAttribute('width', String(natW))
        pattern.setAttribute('height', String(natH))

        const patImg = doc.createElementNS(svgNs, 'image')
        patImg.setAttribute('href', href)
        patImg.setAttribute('width', String(natW))
        patImg.setAttribute('height', String(natH))
        pattern.appendChild(patImg)
        defs.appendChild(pattern)

        const rect = doc.createElementNS(svgNs, 'rect')
        rect.setAttribute('x', '0')
        rect.setAttribute('y', '0')
        rect.setAttribute('width', String(w))
        rect.setAttribute('height', String(h))
        rect.setAttribute('fill', `url(#${patId})`)
        const clipPath = imgEl.getAttribute('clip-path')
        if (clipPath) rect.setAttribute('clip-path', clipPath)
        const opacity = imgEl.getAttribute('opacity')
        if (opacity) rect.setAttribute('opacity', opacity)
        const styleAttr = imgEl.getAttribute('style')
        if (styleAttr) rect.setAttribute('style', styleAttr)

        imgEl.parentNode?.replaceChild(rect, imgEl)
        return
      }

      let imgW = w
      let imgH = h
      let x = 0
      let y = 0

      if (fit === 'scroll') {
        imgW = scale === 100 ? Math.max(w, natW) : Math.max(w, w * (scale / 100))
        imgH = imgW * (natH / natW)
        const maxScrollX = Math.max(0, imgW - w)
        const maxScrollY = Math.max(0, imgH - h)
        x = -Math.round((offsetX / 100) * maxScrollX)
        y = -Math.round((offsetY / 100) * maxScrollY)
      } else if (fit === 'contain') {
        const factor = Math.min(w / natW, h / natH)
        imgW = natW * factor
        imgH = natH * factor
        x = (w - imgW) * 0.5
        y = (h - imgH) * 0.5
      } else {
        // 'cover'
        if (scale === 100) {
          const factor = Math.max(w / natW, h / natH)
          imgW = natW * factor
          imgH = natH * factor
        } else {
          imgW = w * (scale / 100)
          imgH = imgW * (natH / natW)
        }
        x = (w - imgW) * (offsetX / 100)
        y = (h - imgH) * (offsetY / 100)
      }

      imgEl.setAttribute('x', String(x))
      imgEl.setAttribute('y', String(y))
      imgEl.setAttribute('width', String(imgW))
      imgEl.setAttribute('height', String(imgH))
      imgEl.setAttribute('preserveAspectRatio', 'none')
    })
  )
}

function getEffectivePageBackground(
  editor: Editor,
  includeBackground: boolean,
  forceOpaque: boolean
): { color: string; opacity: number } | null {
  if (!includeBackground && !forceOpaque) return null
  const meta = editor.getCurrentPage().meta as Record<string, unknown> | undefined
  const bg = meta?.figumaBackground as PageBackgroundMeta | undefined
  if (bg && bg.visible !== false && typeof bg.color === 'string') {
    const opacity = typeof bg.opacity === 'number' ? Math.max(0, Math.min(100, bg.opacity)) / 100 : 1
    if (opacity > 0 || forceOpaque) {
      return { color: bg.color, opacity: forceOpaque && opacity === 0 ? 1 : opacity }
    }
  }
  return forceOpaque ? { color: '#ffffff', opacity: 1 } : { color: '#f9fafb', opacity: 1 }
}

function prependBackgroundRect(
  svgEl: SVGSVGElement,
  bg: { color: string; opacity: number }
): void {
  const rect = svgEl.ownerDocument.createElementNS('http://www.w3.org/2000/svg', 'rect')
  const vb = svgEl.getAttribute('viewBox')
  if (vb) {
    const parts = vb.trim().split(/[\s,]+/)
    if (parts.length === 4) {
      rect.setAttribute('x', parts[0])
      rect.setAttribute('y', parts[1])
      rect.setAttribute('width', parts[2])
      rect.setAttribute('height', parts[3])
    }
  }
  if (!rect.hasAttribute('width')) {
    rect.setAttribute('x', '0')
    rect.setAttribute('y', '0')
    rect.setAttribute('width', '100%')
    rect.setAttribute('height', '100%')
  }
  rect.setAttribute('fill', bg.color)
  if (bg.opacity < 1) {
    rect.setAttribute('fill-opacity', String(bg.opacity))
  }
  svgEl.insertBefore(rect, svgEl.firstChild)
}

async function rasterizeSvgElement(
  svgEl: SVGSVGElement,
  width: number,
  height: number,
  format: 'png' | 'jpeg',
  bg: { color: string; opacity: number } | null
): Promise<Blob> {
  const w = Math.max(1, Math.round(width))
  const h = Math.max(1, Math.round(height))
  svgEl.setAttribute('width', String(w))
  svgEl.setAttribute('height', String(h))

  const serialized = new XMLSerializer().serializeToString(svgEl)
  const svgBlob = new Blob([serialized], { type: 'image/svg+xml;charset=utf-8' })
  // Use a data URL rather than a blob: URL so SVGs containing <foreignObject>
  // (e.g. text shapes) do not taint the canvas in Chromium.
  const svgUrl = await readBlobAsDataUrl(svgBlob)

  const img = new Image()
  img.crossOrigin = 'anonymous'
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve()
    img.onerror = () => reject(new Error('Failed to render export image'))
    img.src = svgUrl
  })

  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas 2D context unavailable')

  if (format === 'jpeg') {
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, w, h)
  }
  if (bg) {
    ctx.save()
    ctx.globalAlpha = bg.opacity
    ctx.fillStyle = bg.color
    ctx.fillRect(0, 0, w, h)
    ctx.restore()
  }

  ctx.drawImage(img, 0, 0, w, h)

  const mimeType = format === 'jpeg' ? 'image/jpeg' : 'image/png'
  const quality = format === 'jpeg' ? 0.92 : undefined
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), mimeType, quality)
  )
  if (!blob) throw new Error('Failed to encode export image')
  return blob
}

function injectSingleFrameSvg(
  editor: Editor,
  svgEl: SVGSVGElement,
  ids: TLShapeId[]
): void {
  if (ids.length !== 1) return
  const shape = editor.getShape(ids[0])
  if (!shape || !editor.isShapeFrameLike(shape)) return

  const frame = shape as TLFrameShape
  const doc = svgEl.ownerDocument
  const svgNs = 'http://www.w3.org/2000/svg'
  const pageTransform = editor.getShapePageTransform(frame)
  const transformStr = pageTransform.toCssString()

  const style = getResolvedFigumaStyle(frame)
  const { w, h } = frame.props
  const { tl, tr, br, bl, isUniform } = getClampedCornerRadii(style, w, h)
  const hasRoundedCorners = tl > 0 || tr > 0 || br > 0 || bl > 0

  // tldraw's getSvgElement skips calling toSvg() on singleFrameShapeId, so render
  // the frame's own fills, gradients, image fills, and stroke here.
  const markup = renderToStaticMarkup(
    createElement(
      'svg',
      { xmlns: svgNs },
      createElement(FrameSvgContent, { shape: frame, forExport: true })
    )
  )
  const parsed = new DOMParser().parseFromString(markup, 'image/svg+xml')
  const parsedSvg = parsed.documentElement

  const frameGroup = doc.createElementNS(svgNs, 'g')
  frameGroup.setAttribute('transform', transformStr)
  if (frame.opacity < 1) {
    frameGroup.setAttribute('opacity', String(frame.opacity))
  }
  for (const child of Array.from(parsedSvg.childNodes)) {
    frameGroup.appendChild(doc.importNode(child, true))
  }

  // If the frame has rounded corners, clip its children to the rounded rect
  if (hasRoundedCorners) {
    const safeId = frame.id.replace(/[^a-zA-Z0-9_-]/g, '')
    const outerClipId = `frame-outer-clip-${safeId}`
    let defs = svgEl.querySelector('defs')
    if (!defs) {
      defs = doc.createElementNS(svgNs, 'defs')
      svgEl.insertBefore(defs, svgEl.firstChild)
    }
    const clipPath = doc.createElementNS(svgNs, 'clipPath')
    clipPath.setAttribute('id', outerClipId)
    if (isUniform) {
      const clipRect = doc.createElementNS(svgNs, 'rect')
      clipRect.setAttribute('x', '0')
      clipRect.setAttribute('y', '0')
      clipRect.setAttribute('width', String(w))
      clipRect.setAttribute('height', String(h))
      clipRect.setAttribute('rx', String(tl))
      clipRect.setAttribute('ry', String(tl))
      clipRect.setAttribute('transform', transformStr)
      clipPath.appendChild(clipRect)
    } else {
      const clipShape = doc.createElementNS(svgNs, 'path')
      clipShape.setAttribute('d', buildRoundedRectPath(w, h, tl, tr, br, bl))
      clipShape.setAttribute('transform', transformStr)
      clipPath.appendChild(clipShape)
    }
    defs.appendChild(clipPath)

    const contentNodes = Array.from(svgEl.children).filter(
      (el) => el.tagName.toLowerCase() !== 'defs' && el.tagName.toLowerCase() !== 'style'
    )
    if (contentNodes.length > 0) {
      const clippedChildren = doc.createElementNS(svgNs, 'g')
      clippedChildren.setAttribute('clip-path', `url(#${outerClipId})`)
      for (const node of contentNodes) {
        clippedChildren.appendChild(node)
      }
      svgEl.appendChild(clippedChildren)
    }
  }

  const insertBeforeTarget = Array.from(svgEl.children).find(
    (el) => el.tagName.toLowerCase() !== 'defs' && el.tagName.toLowerCase() !== 'style'
  )
  svgEl.insertBefore(frameGroup, insertBeforeTarget ?? null)
  svgEl.style.backgroundColor = 'transparent'
}

export async function exportShapesToFile(
  editor: Editor,
  selectedShapes: TLShape[],
  options: ExportOptions
): Promise<{ filename: string; width: number; height: number }> {
  const ids = getExportTargetIds(editor, selectedShapes)
  if (ids.length === 0) {
    throw new Error('No visible layers to export')
  }

  const { exportIds, bounds } = resolveFrameExportTargets(editor, ids)
  const { format, scale, background } = options
  const isSvg = format === 'svg'
  setPreferRichTextForeignObjectExport(true)
  let svgResult: Awaited<ReturnType<Editor['getSvgElement']>>
  try {
    svgResult = await editor.getSvgElement(exportIds, {
      scale: isSvg ? 1 : scale,
      pixelRatio: isSvg ? undefined : 1,
      background: false,
      padding: 0,
      ...(bounds ? { bounds } : {}),
    })
  } finally {
    setPreferRichTextForeignObjectExport(false)
  }
  if (!svgResult) {
    throw new Error('Could not generate export')
  }

  injectSingleFrameSvg(editor, svgResult.svg, exportIds)
  applyGradientTextToForeignObjects(svgResult.svg)
  await inlineSvgImages(svgResult.svg)
  await resolveFigumaExportImages(svgResult.svg)
  await embedFontsInSvg(svgResult.svg)

  const bg = getEffectivePageBackground(editor, background, format === 'jpeg')
  let blob: Blob
  if (isSvg) {
    if (bg) {
      prependBackgroundRect(svgResult.svg, bg)
    }
    const serialized = new XMLSerializer().serializeToString(svgResult.svg)
    blob = new Blob([serialized], { type: 'image/svg+xml;charset=utf-8' })
  } else {
    blob = await rasterizeSvgElement(
      svgResult.svg,
      svgResult.width,
      svgResult.height,
      format,
      bg
    )
  }

  const ext = format === 'jpeg' ? 'jpg' : format
  const baseName = getExportBaseName(editor, selectedShapes)
  const filename = `${baseName}.${ext}`
  triggerBlobDownload(blob, filename)

  return {
    filename,
    width: Math.max(1, Math.round(svgResult.width)),
    height: Math.max(1, Math.round(svgResult.height)),
  }
}

async function flattenBlendModeImagesForSvg(svgEl: SVGSVGElement): Promise<void> {
  const images = Array.from(svgEl.querySelectorAll('image'))
  await Promise.all(
    images.map(async (imgEl) => {
      let blendMode: string | null = null
      let cur: Element | null = imgEl
      while (cur && cur !== svgEl) {
        const styleAttr = cur.getAttribute('style') ?? ''
        const m = /mix-blend-mode\s*:\s*([a-z-]+)/i.exec(styleAttr)
        if (m && (m[1] === 'darken' || m[1] === 'multiply')) {
          blendMode = m[1].toLowerCase()
          break
        }
        cur = cur.parentElement
      }
      if (!blendMode) return

      const href =
        imgEl.getAttribute('href') ||
        imgEl.getAttributeNS('http://www.w3.org/1999/xlink', 'href')
      if (!href) return

      try {
        const img = new Image()
        img.crossOrigin = 'anonymous'
        await new Promise<void>((resolve, reject) => {
          img.onload = () => resolve()
          img.onerror = () => reject(new Error('load failed'))
          img.src = href
        })
        const w = img.naturalWidth || img.width
        const h = img.naturalHeight || img.height
        if (w <= 0 || h <= 0) return

        const canvas = document.createElement('canvas')
        canvas.width = w
        canvas.height = h
        const ctx = canvas.getContext('2d')
        if (!ctx) return
        ctx.drawImage(img, 0, 0)
        const imgData = ctx.getImageData(0, 0, w, h)
        const data = imgData.data

        const isNearWhite = (idx: number) => {
          const p = idx * 4
          return data[p + 3] > 0 && data[p] >= 240 && data[p + 1] >= 240 && data[p + 2] >= 240
        }

        const visited = new Uint8Array(w * h)
        const queue = new Int32Array(w * h)
        let head = 0
        let tail = 0

        const pushIfWhite = (x: number, y: number) => {
          if (x < 0 || x >= w || y < 0 || y >= h) return
          const idx = y * w + x
          if (visited[idx] || !isNearWhite(idx)) return
          visited[idx] = 1
          queue[tail++] = idx
        }

        for (let x = 0; x < w; x++) {
          pushIfWhite(x, 0)
          pushIfWhite(x, h - 1)
        }
        for (let y = 0; y < h; y++) {
          pushIfWhite(0, y)
          pushIfWhite(w - 1, y)
        }

        while (head < tail) {
          const idx = queue[head++]
          data[idx * 4 + 3] = 0
          const x = idx % w
          const y = (idx - x) / w
          pushIfWhite(x + 1, y)
          pushIfWhite(x - 1, y)
          pushIfWhite(x, y + 1)
          pushIfWhite(x, y - 1)
        }

        ctx.putImageData(imgData, 0, 0)
        imgEl.setAttribute('href', canvas.toDataURL('image/png'))
        imgEl.removeAttributeNS('http://www.w3.org/1999/xlink', 'href')
      } catch {
        // Keep original href if tainted or failed
      }
    })
  )
}

export async function exportSelectionToSvgString(
  editor: Editor,
  shapeIds: TLShapeId[]
): Promise<string | null> {
  if (shapeIds.length === 0) return null
  const { exportIds, bounds } = resolveFrameExportTargets(editor, shapeIds)
  const svgResult = await editor.getSvgElement(exportIds, {
    scale: 1,
    background: false,
    padding: 0,
    ...(bounds ? { bounds } : {}),
  })
  if (!svgResult) return null
  injectSingleFrameSvg(editor, svgResult.svg, exportIds)
  await inlineSvgImages(svgResult.svg)
  await resolveFigumaExportImages(svgResult.svg)
  await embedFontsInSvg(svgResult.svg)
  await flattenBlendModeImagesForSvg(svgResult.svg)
  return new XMLSerializer().serializeToString(svgResult.svg)
}
