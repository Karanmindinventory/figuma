import {
  AssetRecordType,
  createShapeId,
  type Editor,
  type TLAssetId,
  type TLShapeId,
  type VecLike,
} from 'tldraw'
import { extractSvgFromText, prepareSvgAsset } from './svgImport'

export function readBlobAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result)
      } else {
        reject(new Error('Failed to read image'))
      }
    }
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read image'))
    reader.readAsDataURL(blob)
  })
}

const IMAGE_URL_EXT_RE = /\.(svg|png|jpe?g|webp|gif|ico|bmp|avif)$/i

export function isImageUrl(raw: string): boolean {
  const trimmed = raw.trim()
  if (!trimmed || /\s/.test(trimmed)) return false
  if (/^data:image\/[a-z0-9.+-]+[,;]/i.test(trimmed)) return true
  if (!/^https?:\/\//i.test(trimmed) && !trimmed.startsWith('/')) return false
  try {
    const base = typeof window !== 'undefined' ? window.location.origin : 'http://localhost'
    const parsed = new URL(trimmed, base)
    return IMAGE_URL_EXT_RE.test(parsed.pathname)
  } catch {
    return false
  }
}

export function getMimeTypeFromImagePath(pathname: string): string {
  const ext = pathname.split('.').pop()?.toLowerCase()
  switch (ext) {
    case 'svg':
      return 'image/svg+xml'
    case 'jpg':
    case 'jpeg':
      return 'image/jpeg'
    case 'webp':
      return 'image/webp'
    case 'gif':
      return 'image/gif'
    case 'ico':
      return 'image/x-icon'
    case 'bmp':
      return 'image/bmp'
    case 'avif':
      return 'image/avif'
    default:
      return 'image/png'
  }
}

export function getImageDimensions(
  src: string,
  crossOrigin = true
): Promise<{ w: number; h: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    if (crossOrigin) {
      img.crossOrigin = 'anonymous'
    }
    img.onload = () => resolve({ w: img.naturalWidth || 240, h: img.naturalHeight || 240 })
    img.onerror = () => reject(new Error('Failed to load image'))
    img.src = src
  })
}

export async function copyImageSrcToClipboard(src: string): Promise<boolean> {
  if (!navigator.clipboard || typeof ClipboardItem === 'undefined') return false
  try {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve()
      img.onerror = () => reject(new Error('Image load failed'))
      img.src = src
    })
    const canvas = document.createElement('canvas')
    canvas.width = img.naturalWidth || 240
    canvas.height = img.naturalHeight || 240
    const ctx = canvas.getContext('2d')
    if (!ctx) return false
    ctx.drawImage(img, 0, 0)
    const pngBlob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/png')
    )
    if (!pngBlob) return false
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob })])
    return true
  } catch {
    return false
  }
}

export async function readImageFromClipboard(): Promise<string | null> {
  if (!navigator.clipboard?.read) return null
  try {
    const items = await navigator.clipboard.read()
    for (const item of items) {
      const imageType = item.types.find((t) => t.startsWith('image/'))
      if (imageType) {
        const blob = await item.getType(imageType)
        return await readBlobAsDataUrl(blob)
      }
    }
    return null
  } catch {
    return null
  }
}

export function insertImageShapeOnEditor(
  editor: Editor,
  opts: {
    src: string
    w: number
    h: number
    mimeType: string
    name: string
    historyLabel: string
    point?: VecLike
  }
): TLShapeId {
  const maxDim = 640
  const scale = Math.min(1, maxDim / Math.max(opts.w, opts.h))
  const finalW = Math.max(8, Math.round(opts.w * scale))
  const finalH = Math.max(8, Math.round(opts.h * scale))

  const assetId: TLAssetId = AssetRecordType.createId()
  const shapeId = createShapeId()
  const center = opts.point ?? editor.getViewportPageBounds().center

  editor.markHistoryStoppingPoint(opts.historyLabel)
  editor.createAssets([
    {
      id: assetId,
      type: 'image',
      typeName: 'asset',
      props: {
        name: opts.name,
        src: opts.src,
        w: opts.w,
        h: opts.h,
        mimeType: opts.mimeType,
        isAnimated: false,
      },
      meta: {},
    },
  ])
  editor.createShape({
    id: shapeId,
    type: 'image',
    x: Math.round(center.x - finalW / 2),
    y: Math.round(center.y - finalH / 2),
    props: {
      assetId,
      w: finalW,
      h: finalH,
    },
  })
  editor.select(shapeId)
  editor.setCurrentTool('select')
  return shapeId
}

export async function insertImageFileOnEditor(
  editor: Editor,
  file: File,
  opts?: {
    point?: VecLike
    historyLabel?: string
  }
): Promise<TLShapeId | null> {
  const isSvg = file.type === 'image/svg+xml' || /\.svg$/i.test(file.name)
  if (isSvg) {
    const rawSvg = await file.text()
    const svgText = extractSvgFromText(rawSvg)
    if (!svgText) return null
    const { dataUrl, w, h } = prepareSvgAsset(svgText)
    return insertImageShapeOnEditor(editor, {
      src: dataUrl,
      w,
      h,
      mimeType: 'image/svg+xml',
      name: file.name || 'Uploaded SVG',
      historyLabel: opts?.historyLabel ?? 'upload-svg',
      point: opts?.point,
    })
  }

  if (!file.type.startsWith('image/')) {
    return null
  }

  const src = await readBlobAsDataUrl(file)
  const { w, h } = await getImageDimensions(src)
  return insertImageShapeOnEditor(editor, {
    src,
    w,
    h,
    mimeType: file.type || getMimeTypeFromImagePath(file.name),
    name: file.name || 'Uploaded Image',
    historyLabel: opts?.historyLabel ?? 'upload-image',
    point: opts?.point,
  })
}

