import { useEffect, useState } from 'react'
import {
  ArrowShapeUtil,
  BookmarkShapeUtil,
  DrawShapeUtil,
  EmbedShapeUtil,
  GeoShapeUtil,
  Group2d,
  HTMLContainer,
  ImageShapeUtil,
  LineShapeUtil,
  NoteShapeUtil,
  Polyline2d,
  TextShapeUtil,
  Vec,
  VideoShapeUtil,
  getDisplayValues,
  getIndexBetween,
  renderHtmlFromRichText,
  renderHtmlFromRichTextForMeasurement,
  sortByIndex,
  type BoundsSnapGeometry,
  type ComputedCache,
  type Editor,
  type JsonObject,
  type SvgExportContext,
  type TLArrowShape,
  type TLDrawShape,
  type TLGeoShape,
  type TLHandle,
  type TLHandleDragInfo,
  type TLImageShape,
  type TLLineShape,
  type TLShape,
  type TLShapePartial,
  type TLTextShape,
} from 'tldraw'
import { ScrollableImageContent } from './ImageFillLayerView'
import {
  buildCssGradient,
  buildRoundedPolygonPath,
  DEFAULT_GRADIENT,
  getClampedCornerRadii,
  getPolygonPointsList,
  getResolvedFigumaStyle,
  getStarPointsList,
  getSvgLinearGradientCoords,
  hexToRgb,
  updateShapeImageScrollOffset,
} from '../utils/figumaStyle'

let preferRichTextForeignObjectExport = false

export function setPreferRichTextForeignObjectExport(enabled: boolean): void {
  preferRichTextForeignObjectExport = enabled
}
import {
  applyFigumaStyleToSvgDataUrl,
  applyFigumaStyleToSvgMarkup,
  getCachedSvgText,
  getInlineSvgExportData,
  isSvgImageSource,
  loadSvgTextFromSrc,
} from '../utils/svgImport'
import {
  CustomArrowBody,
  CustomGeoBody,
  NativeArrowBody,
  NativeGeoBody,
  type ArrowBreakPoint,
} from './GeoShapeViews'

const CUSTOM_GEO_TYPES = new Set([
  'rectangle',
  'ellipse',
  'triangle',
  'diamond',
  'pentagon',
  'hexagon',
  'octagon',
  'star',
  'arrow-right',
])

export function getFullBoundsSnapGeometry(
  editor: Editor,
  shape: TLShape
): BoundsSnapGeometry {
  const bounds = editor.getShapeGeometry(shape).bounds
  return {
    points: [
      ...bounds.cornersAndCenter,
      { x: bounds.midX, y: bounds.minY },
      { x: bounds.maxX, y: bounds.midY },
      { x: bounds.midX, y: bounds.maxY },
      { x: bounds.minX, y: bounds.midY },
    ],
  }
}

function getCustomGeoIndicatorPath(shape: TLGeoShape): Path2D | undefined {
  const { w, h, geo, flipX, flipY } = shape.props
  const style = getResolvedFigumaStyle(shape)
  const flipPt = (p: { x: number; y: number }) => ({
    x: flipX ? w - p.x : p.x,
    y: flipY ? h - p.y : p.y,
  })

  switch (geo) {
    case 'rectangle': {
      const { tl, tr, br, bl } = getClampedCornerRadii(style, w, h)
      const path = new Path2D()
      path.roundRect(0, 0, w, h, [tl, tr, br, bl])
      return path
    }
    case 'ellipse': {
      const path = new Path2D()
      path.ellipse(w / 2, h / 2, w / 2, h / 2, 0, 0, Math.PI * 2)
      return path
    }
    case 'triangle': {
      const pts = [
        { x: w / 2, y: 0 },
        { x: w, y: h },
        { x: 0, y: h },
      ].map(flipPt)
      return new Path2D(buildRoundedPolygonPath(pts, style.cornerRadius))
    }
    case 'diamond': {
      const pts = [
        { x: w / 2, y: 0 },
        { x: w, y: h / 2 },
        { x: w / 2, y: h },
        { x: 0, y: h / 2 },
      ].map(flipPt)
      return new Path2D(buildRoundedPolygonPath(pts, style.cornerRadius))
    }
    case 'pentagon':
      return new Path2D(
        buildRoundedPolygonPath(getPolygonPointsList(5, w, h).map(flipPt), style.cornerRadius)
      )
    case 'hexagon':
      return new Path2D(
        buildRoundedPolygonPath(getPolygonPointsList(6, w, h).map(flipPt), style.cornerRadius)
      )
    case 'octagon':
      return new Path2D(
        buildRoundedPolygonPath(getPolygonPointsList(8, w, h).map(flipPt), style.cornerRadius)
      )
    case 'star':
      return new Path2D(
        buildRoundedPolygonPath(getStarPointsList(w, h).map(flipPt), style.cornerRadius)
      )
    case 'arrow-right': {
      const headW = Math.min(w * 0.45, h * 0.55)
      const shaftTop = h * 0.25
      const shaftBottom = h * 0.75
      const shaftEnd = w - headW
      const pts = [
        { x: 0, y: shaftTop },
        { x: shaftEnd, y: shaftTop },
        { x: shaftEnd, y: 0 },
        { x: w, y: h / 2 },
        { x: shaftEnd, y: h },
        { x: shaftEnd, y: shaftBottom },
        { x: 0, y: shaftBottom },
      ].map(flipPt)
      return new Path2D(buildRoundedPolygonPath(pts, style.cornerRadius))
    }
    default:
      return undefined
  }
}

export class SmartGeoShapeUtil extends GeoShapeUtil {
  override getDefaultProps(): TLGeoShape['props'] {
    return {
      ...super.getDefaultProps(),
      dash: 'solid',
    }
  }

  override getBoundsSnapGeometry(shape: Parameters<GeoShapeUtil['getBoundsSnapGeometry']>[0]) {
    return getFullBoundsSnapGeometry(this.editor, shape)
  }

  override component(shape: TLGeoShape) {
    if (CUSTOM_GEO_TYPES.has(shape.props.geo)) {
      return (
        <CustomGeoBody
          shape={shape}
          onImageScrollOffsetChange={(layerId, nextX, nextY) =>
            updateShapeImageScrollOffset(this.editor, shape.id, nextX, nextY, layerId)
          }
        />
      )
    }
    return <NativeGeoBody util={this} shape={shape} />
  }

  override getIndicatorPath(shape: TLGeoShape): Path2D | undefined {
    if (CUSTOM_GEO_TYPES.has(shape.props.geo)) {
      return getCustomGeoIndicatorPath(shape)
    }
    return super.getIndicatorPath(shape)
  }

  override toSvg(shape: TLGeoShape, ctx: SvgExportContext) {
    if (CUSTOM_GEO_TYPES.has(shape.props.geo)) {
      return <CustomGeoBody shape={shape} asGroup />
    }
    return super.toSvg(shape, ctx)
  }
}

const SmartTextBase = TextShapeUtil.configure({
  getCustomDisplayValues(_editor, shape) {
    const style = getResolvedFigumaStyle(shape)
    const topFill = style.fills.find((f) => f.visible)
    let color = 'transparent'
    if (topFill) {
      if (topFill.type === 'solid') {
        const { r, g, b } = hexToRgb(topFill.color)
        color = `rgba(${r}, ${g}, ${b}, ${topFill.opacity / 100})`
      } else if (topFill.type === 'gradient') {
        color = topFill.gradient?.stops[0]?.color ?? '#000000'
      }
    }
    return {
      color,
      fontFamily: style.fontFamily,
      fontWeight: String(style.fontWeight),
      lineHeight: style.lineHeight / 100,
    }
  },
})

function getLetterSpacingCss(letterSpacing: number): string | undefined {
  return letterSpacing !== 0 ? `${letterSpacing / 100}em` : undefined
}

function getTextTransformCss(textCase: string | undefined): React.CSSProperties['textTransform'] {
  switch (textCase) {
    case 'uppercase':
      return 'uppercase'
    case 'lowercase':
      return 'lowercase'
    case 'title':
      return 'capitalize'
    default:
      return undefined
  }
}

export class SmartTextShapeUtil extends SmartTextBase {
  private _sizeCache: ComputedCache<{ width: number; height: number }, TLTextShape> | null = null

  private getSizeCache() {
    if (!this._sizeCache) {
      this._sizeCache = this.editor.store.createComputedCache(
        'smart text size',
        (shape: TLTextShape) => {
          this.editor.fonts.trackFontsForShape(shape)
          return this.measureTextDimensions(shape)
        },
        { areRecordsEqual: (a, b) => a.props === b.props && a.meta === b.meta }
      )
    }
    return this._sizeCache
  }

  private measureTextDimensions(shape: TLTextShape): { width: number; height: number } {
    const dv = getDisplayValues(this, shape)
    const style = getResolvedFigumaStyle(shape)
    const minWidth = 16
    const maybeFixedWidth = shape.props.autoSize
      ? null
      : Math.max(minWidth, Math.floor(shape.props.w))
    const html = renderHtmlFromRichTextForMeasurement(this.editor, shape.props.richText)
    const letterSpacing = getLetterSpacingCss(style.letterSpacing)
    const textTransform = getTextTransformCss(style.textCase)
    const otherStyles: Record<string, string> = {}
    if (letterSpacing) otherStyles['letter-spacing'] = letterSpacing
    if (textTransform) otherStyles['text-transform'] = textTransform

    const result = this.editor.textMeasure.measureHtml(html, {
      lineHeight: dv.lineHeight,
      fontWeight: dv.fontWeight,
      fontStyle: dv.fontStyle,
      padding: '0px',
      fontFamily: dv.fontFamily,
      fontSize: dv.fontSize,
      maxWidth: maybeFixedWidth,
      otherStyles,
    })

    return {
      width: maybeFixedWidth ?? Math.max(minWidth, result.w + 1),
      height: Math.max(dv.fontSize, result.h),
    }
  }

  override getMinDimensions(shape: TLTextShape) {
    return this.getSizeCache().get(shape.id) ?? this.measureTextDimensions(shape)
  }

  override onBeforeUpdate(prev: TLTextShape, next: TLTextShape) {
    if (!next.props.autoSize) return

    const styleDidChange =
      prev.props.size !== next.props.size ||
      prev.props.textAlign !== next.props.textAlign ||
      prev.props.font !== next.props.font ||
      (prev.props.scale !== 1 && next.props.scale === 1)

    const textDidChange = prev.props.richText !== next.props.richText

    let metaStyleDidChange = false
    if (prev.meta !== next.meta) {
      const prevStyle = getResolvedFigumaStyle(prev)
      const nextStyle = getResolvedFigumaStyle(next)
      metaStyleDidChange =
        prevStyle.letterSpacing !== nextStyle.letterSpacing ||
        prevStyle.fontFamily !== nextStyle.fontFamily ||
        prevStyle.fontWeight !== nextStyle.fontWeight ||
        prevStyle.lineHeight !== nextStyle.lineHeight ||
        prevStyle.textCase !== nextStyle.textCase
    }

    if (!styleDidChange && !textDidChange && !metaStyleDidChange) return

    const boundsA = this.getMinDimensions(prev)
    const boundsB = this.measureTextDimensions(next)

    const wA = boundsA.width * prev.props.scale
    const hA = boundsA.height * prev.props.scale
    const wB = boundsB.width * next.props.scale
    const hB = boundsB.height * next.props.scale

    let delta: Vec | undefined

    switch (next.props.textAlign) {
      case 'middle': {
        delta = new Vec((wB - wA) / 2, textDidChange ? 0 : (hB - hA) / 2)
        break
      }
      case 'end': {
        delta = new Vec(wB - wA, textDidChange ? 0 : (hB - hA) / 2)
        break
      }
      default: {
        if (textDidChange) break
        delta = new Vec(0, (hB - hA) / 2)
        break
      }
    }

    if (delta) {
      delta.rot(next.rotation)
      const { x, y } = next
      return {
        ...next,
        x: x - delta.x,
        y: y - delta.y,
        props: { ...next.props, w: wB },
      }
    }

    return {
      ...next,
      props: { ...next.props, w: wB },
    }
  }

  override getDefaultProps(): TLTextShape['props'] {
    return {
      ...super.getDefaultProps(),
      font: 'sans',
      textAlign: 'start',
      autoSize: true,
    }
  }

  override getBoundsSnapGeometry(shape: Parameters<TextShapeUtil['getBoundsSnapGeometry']>[0]) {
    return getFullBoundsSnapGeometry(this.editor, shape)
  }

  override component(shape: TLTextShape) {
    const base = super.component(shape)
    const style = getResolvedFigumaStyle(shape)
    const topFill = style.fills.find((f) => f.visible)
    const isGradient = topFill?.type === 'gradient'

    return (
      <div
        className="figuma-custom-text-wrap"
        data-gradient-text={isGradient ? 'true' : undefined}
        data-vertical-align={style.textVerticalAlign}
        style={
          {
            width: '100%',
            height: '100%',
            '--figuma-font-family': style.fontFamily,
            '--figuma-font-weight': String(style.fontWeight),
            letterSpacing: getLetterSpacingCss(style.letterSpacing),
            textTransform: getTextTransformCss(style.textCase),
            ...(isGradient
              ? {
                  '--figuma-text-gradient': buildCssGradient(
                    topFill.gradient ?? DEFAULT_GRADIENT
                  ),
                }
              : {}),
          } as React.CSSProperties
        }
      >
        {base}
      </div>
    )
  }

  override toSvg(shape: TLTextShape, ctx: SvgExportContext) {
    const style = getResolvedFigumaStyle(shape)
    const shapeScale = shape.props.scale && shape.props.scale > 0 ? shape.props.scale : 1
    const bounds = this.editor.getShapeGeometry(shape).bounds
    const unscaledWidth = bounds.width / shapeScale
    const unscaledHeight = bounds.height / shapeScale
    const sizeBase: Record<string, number> = { s: 18, m: 24, l: 36, xl: 44 }
    const basePx = sizeBase[shape.props.size] ?? 24

    if (preferRichTextForeignObjectExport || ctx.pixelRatio !== null) {
      const inkMargin = Math.ceil(basePx * 0.3)
      const lineHeightMultiplier = style.lineHeight > 0 ? style.lineHeight / 100 : 1.4
      const lineHeightPx = Math.round(basePx * lineHeightMultiplier)
      const html = renderHtmlFromRichText(this.editor, shape.props.richText)
      const textTransformCss = getTextTransformCss(style.textCase)
      const align = shape.props.textAlign
      const cssTextAlign = align === 'middle' ? 'center' : align
      const justifyContent =
        cssTextAlign === 'center'
          ? 'center'
          : cssTextAlign === 'start'
            ? 'flex-start'
            : 'flex-end'
      const alignItems =
        style.textVerticalAlign === 'top'
          ? 'flex-start'
          : style.textVerticalAlign === 'bottom'
            ? 'flex-end'
            : 'center'
      const topFill = style.fills.find((f) => f.visible)
      const isGradient = topFill?.type === 'gradient'
      const gradientCss = isGradient
        ? buildCssGradient(topFill.gradient ?? DEFAULT_GRADIENT)
        : undefined
      const letterSpacingCss = getLetterSpacingCss(style.letterSpacing)

      return (
        <g style={style.blendMode !== 'normal' ? { mixBlendMode: style.blendMode } : undefined}>
          <foreignObject
            x={-inkMargin}
            y={-inkMargin}
            width={Math.max(1, Math.ceil(unscaledWidth) + inkMargin * 2)}
            height={Math.max(1, Math.ceil(unscaledHeight) + inkMargin * 2)}
            className="tl-export-embed-styles tl-rich-text tl-rich-text-svg"
            data-figuma-text-gradient={gradientCss}
          >
            <div
              className="figuma-custom-text-wrap"
              style={
                {
                  display: 'flex',
                  fontFamily: style.fontFamily,
                  fontWeight: String(style.fontWeight),
                  '--figuma-font-family': style.fontFamily,
                  '--figuma-font-weight': String(style.fontWeight),
                  width: '100%',
                  height: '100%',
                  justifyContent,
                  alignItems,
                  padding: `${inkMargin}px`,
                  boxSizing: 'border-box',
                  letterSpacing: letterSpacingCss,
                  textTransform: textTransformCss,
                } as React.CSSProperties
              }
            >
              <div
                  style={
                  {
                    display: 'flex',
                    alignItems,
                    justifyContent,
                    width: Math.ceil(unscaledWidth),
                    minWidth: Math.ceil(unscaledWidth),
                    height: Math.ceil(unscaledHeight),
                    minHeight: `${lineHeightPx}px`,
                    fontSize: `${basePx}px`,
                    fontFamily: style.fontFamily,
                    fontWeight: style.fontWeight,
                    lineHeight: `${lineHeightPx}px`,
                    '--tl-rich-text-heading-line-height': lineHeightMultiplier,
                    textAlign: cssTextAlign,
                    letterSpacing: letterSpacingCss,
                    textTransform: textTransformCss,
                  } as React.CSSProperties
                }
              >
                <div
                  data-figuma-gradient-target={isGradient ? 'true' : undefined}
                  style={{
                    color: isGradient ? 'transparent' : style.fillColor,
                    opacity: isGradient
                      ? (topFill?.opacity ?? 100) / 100
                      : style.fillOpacity / 100,
                    width: '100%',
                    wordWrap: 'break-word',
                    overflowWrap: 'break-word',
                    whiteSpace: 'pre-wrap',
                  }}
                  dangerouslySetInnerHTML={{ __html: html }}
                />
              </div>
            </div>
          </foreignObject>
        </g>
      )
    }

    const rawText = this.getText(shape) || ''
    const transformedText = (() => {
      switch (style.textCase) {
        case 'uppercase':
          return rawText.toUpperCase()
        case 'lowercase':
          return rawText.toLowerCase()
        case 'title':
          return rawText.replace(/\b\w/g, (c) => c.toUpperCase())
        default:
          return rawText
      }
    })()

    const fontSize = basePx
    const lineHeightPx =
      style.lineHeight > 0 ? fontSize * (style.lineHeight / 100) : fontSize * 1.4

    const primaryFamily = (style.fontFamily || 'Inter, sans-serif')
      .split(',')[0]
      .replace(/['"]/g, '')
      .trim()

    const wrapLines = (): string[] => {
      const paragraphs = transformedText.split('\n')
      if (shape.props.autoSize || unscaledWidth <= 0 || typeof document === 'undefined') {
        return paragraphs
      }
      const canvas = document.createElement('canvas')
      const c2d = canvas.getContext('2d')
      if (!c2d) return paragraphs
      c2d.font = `${style.fontWeight} ${fontSize}px ${style.fontFamily}`
      if ('letterSpacing' in c2d) {
        ;(c2d as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing =
          style.letterSpacing !== 0 ? `${(style.letterSpacing / 100) * fontSize}px` : '0px'
      }
      const maxW = Math.max(1, unscaledWidth)
      const wrapped: string[] = []
      for (const para of paragraphs) {
        if (!para) {
          wrapped.push('')
          continue
        }
        const words = para.split(/(\s+)/)
        let line = ''
        for (const token of words) {
          const test = line + token
          if (line && token.trim() && c2d.measureText(test).width > maxW + 0.5) {
            wrapped.push(line.trimEnd())
            line = token.trimStart()
          } else {
            line = test
          }
        }
        if (line) wrapped.push(line)
      }
      return wrapped.length > 0 ? wrapped : ['']
    }

    const lines = wrapLines()
    const align = shape.props.textAlign
    const textAnchor = align === 'middle' ? 'middle' : align === 'end' ? 'end' : 'start'
    const anchorX =
      align === 'middle' ? unscaledWidth / 2 : align === 'end' ? unscaledWidth : 0
    const totalTextHeight = lines.length * lineHeightPx
    const topOffset = Math.max(0, (unscaledHeight - totalTextHeight) / 2)
    const firstLineY = topOffset + (lineHeightPx - fontSize) / 2 + fontSize * 0.85

    const topFill = style.fills.find((f) => f.visible)
    const isGradient = topFill?.type === 'gradient'
    const safeId = shape.id.replace(/[^a-zA-Z0-9_-]/g, '')
    const gradId = `text-grad-${safeId}`
    const grad = topFill?.gradient ?? DEFAULT_GRADIENT
    const sortedStops = [...grad.stops].sort((a, b) => a.position - b.position)

    return (
      <g style={style.blendMode !== 'normal' ? { mixBlendMode: style.blendMode } : undefined}>
        {isGradient && (
          <defs>
            {grad.type === 'radial' ? (
              <radialGradient id={gradId} cx="50%" cy="50%" r="50%">
                {sortedStops.map((s) => (
                  <stop
                    key={s.id}
                    offset={`${s.position}%`}
                    stopColor={s.color}
                    stopOpacity={s.opacity / 100}
                  />
                ))}
              </radialGradient>
            ) : (
              <linearGradient id={gradId} {...getSvgLinearGradientCoords(grad.angle)}>
                {sortedStops.map((s) => (
                  <stop
                    key={s.id}
                    offset={`${s.position}%`}
                    stopColor={s.color}
                    stopOpacity={s.opacity / 100}
                  />
                ))}
              </linearGradient>
            )}
          </defs>
        )}
        <text
          x={anchorX}
          y={firstLineY}
          textAnchor={textAnchor}
          fontFamily={primaryFamily || 'Inter'}
          fontSize={fontSize}
          fontWeight={style.fontWeight}
          letterSpacing={style.letterSpacing !== 0 ? `${style.letterSpacing / 100}em` : undefined}
          fill={isGradient ? `url(#${gradId})` : style.fillColor}
          fillOpacity={isGradient ? (topFill?.opacity ?? 100) / 100 : style.fillOpacity / 100}
        >
          {lines.map((line, i) => (
            <tspan
              key={i}
              x={anchorX}
              dy={i === 0 ? 0 : lineHeightPx}
              xmlSpace="preserve"
            >
              {line || ' '}
            </tspan>
          ))}
        </text>
      </g>
    )
  }
}

export class SmartNoteShapeUtil extends NoteShapeUtil {
  override getBoundsSnapGeometry(shape: Parameters<NoteShapeUtil['getBoundsSnapGeometry']>[0]) {
    return getFullBoundsSnapGeometry(this.editor, shape)
  }
}

function StyledSvgImageView({
  src,
  w,
  h,
  style,
}: {
  src: string
  w: number
  h: number
  style: ReturnType<typeof getResolvedFigumaStyle>
}) {
  const [rawSvg, setRawSvg] = useState<string | null>(() => getCachedSvgText(src))

  useEffect(() => {
    const cached = getCachedSvgText(src)
    if (cached) {
      setRawSvg(cached)
      return
    }
    let cancelled = false
    loadSvgTextFromSrc(src).then((text) => {
      if (!cancelled && text) setRawSvg(text)
    })
    return () => {
      cancelled = true
    }
  }, [src])

  const styledMarkup = rawSvg ? applyFigumaStyleToSvgMarkup(rawSvg, style, true) : null

  return (
    <HTMLContainer
      style={{
        width: w,
        height: h,
        overflow: 'visible',
        pointerEvents: 'all',
      }}
    >
      {styledMarkup ? (
        <div
          style={{ width: w, height: h, overflow: 'visible', pointerEvents: 'none' }}
          dangerouslySetInnerHTML={{ __html: styledMarkup }}
        />
      ) : (
        <img
          src={src}
          alt=""
          draggable={false}
          style={{ width: w, height: h, display: 'block', pointerEvents: 'none', userSelect: 'none' }}
        />
      )}
    </HTMLContainer>
  )
}

export class SmartImageShapeUtil extends ImageShapeUtil {
  override getBoundsSnapGeometry(shape: Parameters<ImageShapeUtil['getBoundsSnapGeometry']>[0]) {
    return getFullBoundsSnapGeometry(this.editor, shape)
  }

  private getSvgAssetInfo(shape: TLImageShape): { src: string } | null {
    if (!shape.props.assetId) return null
    const asset = this.editor.getAsset(shape.props.assetId)
    const src = asset && 'src' in asset.props ? asset.props.src : null
    const mimeType = asset && 'mimeType' in asset.props ? asset.props.mimeType : null
    const name = asset && 'name' in asset.props ? asset.props.name : null
    if (typeof src !== 'string' || !src || !isSvgImageSource(src, mimeType, name)) return null
    return { src }
  }

  override component(shape: TLImageShape) {
    const style = getResolvedFigumaStyle(shape)
    const svgInfo = this.getSvgAssetInfo(shape)
    const hasFigumaPaint = style.strokeVisible || style.fills.some((f) => f.visible)

    if (style.fillImageFit === 'scroll' && shape.props.assetId) {
      const asset = this.editor.getAsset(shape.props.assetId)
      const rawSrc = asset && 'src' in asset.props ? asset.props.src : null
      const cachedSvg = svgInfo && hasFigumaPaint ? getCachedSvgText(svgInfo.src) : null
      const src = cachedSvg ? applyFigumaStyleToSvgDataUrl(cachedSvg, style) : rawSrc
      if (typeof src === 'string' && src) {
        return (
          <ScrollableImageContent
            src={src}
            w={shape.props.w}
            h={shape.props.h}
            offsetX={style.fillImageOffsetX}
            offsetY={style.fillImageOffsetY}
            scale={style.fillImageScale}
            onScrollOffsetChange={(nextX, nextY) =>
              updateShapeImageScrollOffset(this.editor, shape.id, nextX, nextY)
            }
          />
        )
      }
    }
    if (svgInfo && hasFigumaPaint) {
      return (
        <StyledSvgImageView
          src={svgInfo.src}
          w={shape.props.w}
          h={shape.props.h}
          style={style}
        />
      )
    }
    return super.component(shape)
  }

  override async toSvg(shape: TLImageShape, ctx: SvgExportContext) {
    const style = getResolvedFigumaStyle(shape)
    const svgInfo = this.getSvgAssetInfo(shape)
    const hasFigumaPaint = style.strokeVisible || style.fills.some((f) => f.visible)
    const rawSvg = svgInfo ? await loadSvgTextFromSrc(svgInfo.src) : null
    if (style.fillImageFit === 'scroll' && shape.props.assetId) {
      const styledSvgSrc = rawSvg && hasFigumaPaint ? applyFigumaStyleToSvgDataUrl(rawSvg, style) : null
      const asset = this.editor.getAsset(shape.props.assetId)
      const src = styledSvgSrc ?? (asset && 'src' in asset.props ? asset.props.src : null)
      if (typeof src === 'string' && src) {
        const safeId = shape.id.replace(/[^a-zA-Z0-9_-]/g, '')
        const clipId = `img-scroll-clip-${safeId}`
        const { w, h } = shape.props
        return (
          <g>
            <defs>
              <clipPath id={clipId}>
                <rect x={0} y={0} width={w} height={h} />
              </clipPath>
            </defs>
            <image
              href={src}
              x={0}
              y={0}
              width={w}
              height={h}
              preserveAspectRatio="xMidYMid slice"
              clipPath={`url(#${clipId})`}
              data-figuma-fit="scroll"
              data-figuma-offset-x={String(style.fillImageOffsetX)}
              data-figuma-offset-y={String(style.fillImageOffsetY)}
              data-figuma-scale={String(style.fillImageScale)}
              data-figuma-w={String(w)}
              data-figuma-h={String(h)}
            />
          </g>
        )
      }
    }
    if (rawSvg) {
      const safeId = shape.id.replace(/[^a-zA-Z0-9_-]/g, '')
      const inlineSvg = getInlineSvgExportData(
        rawSvg,
        style,
        `svg-${safeId}`,
        shape.props.w,
        shape.props.h
      )
      if (inlineSvg) {
        return (
          <svg
            x={0}
            y={0}
            width={shape.props.w}
            height={shape.props.h}
            viewBox={inlineSvg.viewBox}
            preserveAspectRatio="none"
            overflow="visible"
            dangerouslySetInnerHTML={{ __html: inlineSvg.innerMarkup }}
          />
        )
      }
    }
    return super.toSvg(shape, ctx)
  }
}

export class SmartVideoShapeUtil extends VideoShapeUtil {
  override getBoundsSnapGeometry(shape: Parameters<VideoShapeUtil['getBoundsSnapGeometry']>[0]) {
    return getFullBoundsSnapGeometry(this.editor, shape)
  }
}

export class SmartEmbedShapeUtil extends EmbedShapeUtil {
  override getBoundsSnapGeometry(shape: Parameters<EmbedShapeUtil['getBoundsSnapGeometry']>[0]) {
    return getFullBoundsSnapGeometry(this.editor, shape)
  }
}

function toRgbaColor(hex: string, opacity: number): string {
  if (opacity >= 100) return hex
  const { r, g, b } = hexToRgb(hex)
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(100, opacity)) / 100})`
}

const ConfiguredDrawShapeUtil = DrawShapeUtil.configure({
  getCustomDisplayValues(_editor: Editor, shape: TLDrawShape) {
    const style = getResolvedFigumaStyle(shape)
    const strokeHex =
      style.strokeType === 'gradient'
        ? (style.strokeGradient.stops[0]?.color ?? style.strokeColor)
        : style.strokeColor
    const strokeColor =
      !style.strokeVisible || style.strokeWidth <= 0
        ? 'transparent'
        : toRgbaColor(strokeHex, style.strokeOpacity)
    const fillColor = !style.fillVisible
      ? 'transparent'
      : toRgbaColor(style.fillColor, style.fillOpacity)
    return {
      strokeColor,
      strokeWidth: Math.max(0, style.strokeWidth - 1),
      fillColor,
    }
  },
})

export class SmartDrawShapeUtil extends ConfiguredDrawShapeUtil {
  override getBoundsSnapGeometry(shape: Parameters<DrawShapeUtil['getBoundsSnapGeometry']>[0]) {
    return getFullBoundsSnapGeometry(this.editor, shape)
  }
}

function projectPointToSegment(
  p: { x: number; y: number },
  a: { x: number; y: number },
  b: { x: number; y: number }
): { x: number; y: number; distSq: number } {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const lenSq = dx * dx + dy * dy
  if (lenSq === 0) {
    const ex = p.x - a.x
    const ey = p.y - a.y
    return { x: a.x, y: a.y, distSq: ex * ex + ey * ey }
  }
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq))
  const x = a.x + t * dx
  const y = a.y + t * dy
  const ex = p.x - x
  const ey = p.y - y
  return { x, y, distSq: ex * ex + ey * ey }
}

function findClosestSegmentIndex(
  p: { x: number; y: number },
  pts: { x: number; y: number }[]
): { index: number; point: { x: number; y: number } } {
  let bestIdx = 0
  let bestDistSq = Infinity
  let bestPoint = { x: p.x, y: p.y }
  for (let i = 0; i < pts.length - 1; i++) {
    const res = projectPointToSegment(p, pts[i], pts[i + 1])
    if (res.distSq < bestDistSq) {
      bestDistSq = res.distSq
      bestIdx = i
      bestPoint = { x: res.x, y: res.y }
    }
  }
  return { index: bestIdx, point: bestPoint }
}

function getArrowBreakPoints(shape: TLArrowShape): ArrowBreakPoint[] {
  const meta = shape.meta as Record<string, unknown> | undefined
  const raw = meta?.figumaArrowPoints
  if (!Array.isArray(raw)) return []
  return raw.filter(
    (item): item is ArrowBreakPoint =>
      Boolean(item) &&
      typeof item === 'object' &&
      typeof (item as ArrowBreakPoint).id === 'string' &&
      typeof (item as ArrowBreakPoint).x === 'number' &&
      typeof (item as ArrowBreakPoint).y === 'number'
  )
}

const ConfiguredLineShapeUtil = LineShapeUtil.configure({
  getCustomDisplayValues(_editor: Editor, shape: TLLineShape) {
    const style = getResolvedFigumaStyle(shape)
    const strokeHex =
      style.strokeType === 'gradient'
        ? (style.strokeGradient.stops[0]?.color ?? style.strokeColor)
        : style.strokeColor
    const strokeColor =
      !style.strokeVisible || style.strokeWidth <= 0
        ? 'transparent'
        : toRgbaColor(strokeHex, style.strokeOpacity)
    return {
      strokeColor,
      strokeWidth: style.strokeWidth,
    }
  },
})

export class SmartLineShapeUtil extends ConfiguredLineShapeUtil {
  override getBoundsSnapGeometry(shape: Parameters<LineShapeUtil['getBoundsSnapGeometry']>[0]) {
    return getFullBoundsSnapGeometry(this.editor, shape)
  }

  override onDoubleClick(shape: TLLineShape): TLShapePartial<TLLineShape> | void {
    const pagePoint = this.editor.inputs.getCurrentPagePoint()
    const localPoint = this.editor.getPointInShapeSpace(shape, pagePoint)
    const sorted = Object.values(shape.props.points).sort(sortByIndex)
    if (sorted.length < 2) return
    const { index: segIdx, point } = findClosestSegmentIndex(localPoint, sorted)
    const newIndex = getIndexBetween(sorted[segIdx].index, sorted[segIdx + 1].index)
    const newId = `pt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`
    return {
      id: shape.id,
      type: 'line',
      props: {
        points: {
          ...shape.props.points,
          [newId]: {
            id: newId,
            index: newIndex,
            x: point.x,
            y: point.y,
          },
        },
      },
    }
  }

  override onDoubleClickHandle(
    shape: TLLineShape,
    handle: TLHandle
  ): TLShapePartial<TLLineShape> | void {
    if (handle.type !== 'vertex') return
    const keys = Object.keys(shape.props.points)
    if (keys.length <= 2) return
    const nextPoints = { ...shape.props.points }
    delete nextPoints[handle.id]
    return {
      id: shape.id,
      type: 'line',
      props: {
        points: nextPoints,
      },
    }
  }
}

const ConfiguredArrowShapeUtil = ArrowShapeUtil.configure({
  getCustomDisplayValues(_editor: Editor, shape: TLArrowShape) {
    const style = getResolvedFigumaStyle(shape)
    const strokeHex =
      style.strokeType === 'gradient'
        ? (style.strokeGradient.stops[0]?.color ?? style.strokeColor)
        : style.strokeColor
    const strokeColor =
      !style.strokeVisible || style.strokeWidth <= 0
        ? 'transparent'
        : toRgbaColor(strokeHex, style.strokeOpacity)
    const fillColor = !style.fillVisible
      ? 'transparent'
      : toRgbaColor(style.fillColor, style.fillOpacity)
    return {
      strokeColor,
      strokeWidth: style.strokeWidth,
      fillColor,
    }
  },
})

export class SmartArrowShapeUtil extends ConfiguredArrowShapeUtil {
  override getBoundsSnapGeometry(shape: Parameters<ArrowShapeUtil['getBoundsSnapGeometry']>[0]) {
    return getFullBoundsSnapGeometry(this.editor, shape)
  }

  override getGeometry(shape: TLArrowShape) {
    const breakPoints = getArrowBreakPoints(shape)
    if (breakPoints.length === 0) {
      return super.getGeometry(shape)
    }
    const pts = [shape.props.start, ...breakPoints, shape.props.end].map(Vec.From)
    return new Group2d({ children: [new Polyline2d({ points: pts })] })
  }

  override getHandles(shape: TLArrowShape): TLHandle[] {
    const breakPoints = getArrowBreakPoints(shape)
    const baseHandles = super.getHandles(shape)
    if (breakPoints.length === 0) {
      return baseHandles
    }
    const startHandle = baseHandles.find((h) => h.id === 'start')
    const endHandle = baseHandles.find((h) => h.id === 'end')
    const handles: TLHandle[] = []
    if (startHandle) handles.push(startHandle)
    let prevIndex = startHandle?.index ?? ('a1' as TLHandle['index'])
    const endIndex = endHandle?.index ?? ('a9' as TLHandle['index'])
    for (const bp of breakPoints) {
      const idx = getIndexBetween(prevIndex, endIndex)
      handles.push({
        id: `break:${bp.id}`,
        type: 'vertex',
        index: idx,
        x: bp.x,
        y: bp.y,
        canSnap: true,
      })
      prevIndex = idx
    }
    if (endHandle) handles.push(endHandle)
    return handles
  }

  override onHandleDrag(
    shape: TLArrowShape,
    info: TLHandleDragInfo<TLArrowShape>
  ): TLShapePartial<TLArrowShape> | undefined {
    if (info.handle.id.startsWith('break:')) {
      const targetId = info.handle.id.slice('break:'.length)
      const breakPoints = getArrowBreakPoints(shape)
      const nextBreakPoints = breakPoints.map((bp) =>
        bp.id === targetId ? { ...bp, x: info.handle.x, y: info.handle.y } : bp
      )
      return {
        id: shape.id,
        type: 'arrow',
        meta: {
          ...shape.meta,
          figumaArrowPoints: nextBreakPoints as unknown as JsonObject[],
        },
      }
    }
    return super.onHandleDrag(shape, info)
  }

  override onDoubleClick(shape: TLArrowShape): TLShapePartial<TLArrowShape> | void {
    const pagePoint = this.editor.inputs.getCurrentPagePoint()
    const localPoint = this.editor.getPointInShapeSpace(shape, pagePoint)
    const breakPoints = getArrowBreakPoints(shape)
    const pts = [shape.props.start, ...breakPoints, shape.props.end]
    const { index: segIdx, point } = findClosestSegmentIndex(localPoint, pts)
    const newId = `bp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`
    const nextBreakPoints = [...breakPoints]
    nextBreakPoints.splice(segIdx, 0, { id: newId, x: point.x, y: point.y })
    return {
      id: shape.id,
      type: 'arrow',
      meta: {
        ...shape.meta,
        figumaArrowPoints: nextBreakPoints as unknown as JsonObject[],
      },
    }
  }

  override onDoubleClickHandle(
    shape: TLArrowShape,
    handle: TLHandle
  ): TLShapePartial<TLArrowShape> | void {
    if (handle.id.startsWith('break:')) {
      const targetId = handle.id.slice('break:'.length)
      const nextBreakPoints = getArrowBreakPoints(shape).filter((bp) => bp.id !== targetId)
      return {
        id: shape.id,
        type: 'arrow',
        meta: {
          ...shape.meta,
          figumaArrowPoints: nextBreakPoints as unknown as JsonObject[],
        },
      }
    }
    return super.onDoubleClickHandle(shape, handle)
  }

  override component(shape: TLArrowShape) {
    const breakPoints = getArrowBreakPoints(shape)
    if (breakPoints.length === 0) {
      return <NativeArrowBody util={this} shape={shape} />
    }
    return <CustomArrowBody shape={shape} breakPoints={breakPoints} />
  }

  override getIndicatorPath(shape: TLArrowShape) {
    const breakPoints = getArrowBreakPoints(shape)
    if (breakPoints.length === 0) {
      return super.getIndicatorPath(shape)
    }
    const pts = [shape.props.start, ...breakPoints, shape.props.end]
    const lineD = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ')
    return new Path2D(lineD)
  }
}

export class SmartBookmarkShapeUtil extends BookmarkShapeUtil {
  override getBoundsSnapGeometry(shape: Parameters<BookmarkShapeUtil['getBoundsSnapGeometry']>[0]) {
    return getFullBoundsSnapGeometry(this.editor, shape)
  }
}
