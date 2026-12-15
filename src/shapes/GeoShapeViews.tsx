import {
  ArrowShapeUtil,
  GeoShapeUtil,
  SVGContainer,
  type TLArrowShape,
  type TLFrameShape,
  type TLGeoShape,
} from 'tldraw'
import {
  buildRoundedPolygonPath,
  buildRoundedRectPath,
  DEFAULT_GRADIENT,
  getClampedCornerRadii,
  getPolygonPointsList,
  getResolvedFigumaStyle,
  getStarPointsList,
  getStrokeDashArray,
  getSvgLinearGradientCoords,
  hexToRgb,
  type FigumaStyleMeta,
} from '../utils/figumaStyle'
import { ImageFillLayerView } from './ImageFillLayerView'

function renderGeoElement(
  shape: TLGeoShape,
  style: Pick<
    FigumaStyleMeta,
    | 'cornerRadius'
    | 'cornerRadiusTopLeft'
    | 'cornerRadiusTopRight'
    | 'cornerRadiusBottomRight'
    | 'cornerRadiusBottomLeft'
  >,
  svgProps: Record<string, unknown>
): React.ReactNode {
  const { w, h, geo, flipX, flipY } = shape.props
  const cornerRadius = style.cornerRadius ?? 0
  const sx = flipX ? -1 : 1
  const sy = flipY ? -1 : 1
  const flipTransform =
    flipX || flipY
      ? `translate(${flipX ? w : 0}, ${flipY ? h : 0}) scale(${sx}, ${sy})`
      : undefined

  let element: React.ReactNode
  switch (geo) {
    case 'rectangle': {
      const { tl, tr, br, bl, isUniform } = getClampedCornerRadii(style, w, h)
      element = isUniform ? (
        <rect x={0} y={0} width={w} height={h} rx={tl} ry={tl} {...svgProps} />
      ) : (
        <path d={buildRoundedRectPath(w, h, tl, tr, br, bl)} {...svgProps} />
      )
      break
    }
    case 'ellipse': {
      element = <ellipse cx={w / 2} cy={h / 2} rx={w / 2} ry={h / 2} {...svgProps} />
      break
    }
    case 'triangle': {
      const pts = [
        { x: w / 2, y: 0 },
        { x: w, y: h },
        { x: 0, y: h },
      ]
      element = <path d={buildRoundedPolygonPath(pts, cornerRadius)} {...svgProps} />
      break
    }
    case 'diamond': {
      const pts = [
        { x: w / 2, y: 0 },
        { x: w, y: h / 2 },
        { x: w / 2, y: h },
        { x: 0, y: h / 2 },
      ]
      element = <path d={buildRoundedPolygonPath(pts, cornerRadius)} {...svgProps} />
      break
    }
    case 'pentagon': {
      element = (
        <path
          d={buildRoundedPolygonPath(getPolygonPointsList(5, w, h), cornerRadius)}
          {...svgProps}
        />
      )
      break
    }
    case 'hexagon': {
      element = (
        <path
          d={buildRoundedPolygonPath(getPolygonPointsList(6, w, h), cornerRadius)}
          {...svgProps}
        />
      )
      break
    }
    case 'octagon': {
      element = (
        <path
          d={buildRoundedPolygonPath(getPolygonPointsList(8, w, h), cornerRadius)}
          {...svgProps}
        />
      )
      break
    }
    case 'star': {
      element = (
        <path
          d={buildRoundedPolygonPath(getStarPointsList(w, h), cornerRadius)}
          {...svgProps}
        />
      )
      break
    }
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
      ]
      element = <path d={buildRoundedPolygonPath(pts, cornerRadius)} {...svgProps} />
      break
    }
    default:
      return null
  }

  return flipTransform ? <g transform={flipTransform}>{element}</g> : element
}

export function CustomGeoBody({
  shape,
  asGroup = false,
  onImageScrollOffsetChange,
}: {
  shape: TLGeoShape
  asGroup?: boolean
  onImageScrollOffsetChange?: (layerId: string, nextX: number, nextY: number) => void
}) {
  const style = getResolvedFigumaStyle(shape)
  const { w, h } = shape.props
  const safeId = shape.id.replace(/[^a-zA-Z0-9_-]/g, '')
  const clipId = `geo-clip-${safeId}`
  const visibleFills = [...style.fills].reverse().filter((f) => f.visible)
  const hasAnyImageFill = visibleFills.some((f) => f.type === 'image' && Boolean(f.imageSrc))

  const hasStroke = style.strokeVisible && style.strokeWidth > 0
  const hasGradientStroke = hasStroke && style.strokeType === 'gradient'
  const strokeGradId = `geo-stroke-grad-${safeId}`
  const stroke = hasGradientStroke
    ? `url(#${strokeGradId})`
    : hasStroke
      ? style.strokeColor
      : 'none'
  const strokeOpacity = style.strokeOpacity / 100
  const strokePos = style.strokePosition ?? 'center'
  const strokeWidth = hasStroke
    ? strokePos === 'center'
      ? style.strokeWidth
      : style.strokeWidth * 2
    : 0
  const strokeDasharray = hasStroke
    ? getStrokeDashArray(
        style.strokeStyle,
        style.strokeWidth,
        style.strokeDashLength,
        style.strokeDashGap
      )
    : undefined
  const strokeLinecap = style.strokeStyle === 'dotted' ? 'round' : style.strokeCap
  const strokeLinejoin = style.strokeJoin

  const strokeBody = renderGeoElement(shape, style, {
    fill: 'none',
    stroke,
    strokeOpacity,
    strokeWidth,
    strokeDasharray,
    strokeLinecap,
    strokeLinejoin,
    ...(strokePos === 'inside' && hasStroke ? { clipPath: `url(#${clipId})` } : {}),
    ...(asGroup ? {} : { vectorEffect: 'non-scaling-stroke' as const }),
  })
  if (!strokeBody) return null

  const needsClipPath = hasAnyImageFill || (hasStroke && strokePos === 'inside')
  const strokeDefs = hasGradientStroke ? (
    <defs>
      {style.strokeGradient.type === 'radial' ? (
        <radialGradient id={strokeGradId} cx="50%" cy="50%" r="50%">
          {[...style.strokeGradient.stops]
            .sort((a, b) => a.position - b.position)
            .map((s) => (
              <stop
                key={s.id}
                offset={`${s.position}%`}
                stopColor={s.color}
                stopOpacity={s.opacity / 100}
              />
            ))}
        </radialGradient>
      ) : (
        <linearGradient
          id={strokeGradId}
          {...getSvgLinearGradientCoords(style.strokeGradient.angle)}
        >
          {[...style.strokeGradient.stops]
            .sort((a, b) => a.position - b.position)
            .map((s) => (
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
  ) : null

  const inner = (
    <>
      {needsClipPath && (
        <defs>
          <clipPath id={clipId}>
            {renderGeoElement(shape, style, {})}
          </clipPath>
        </defs>
      )}
      {strokeDefs}
      {hasStroke && strokePos === 'outside' ? strokeBody : null}
      {visibleFills.map((layer, idx) => {
        const layerOpacity = layer.opacity / 100
        if (layer.type === 'image' && layer.imageSrc) {
          return (
            <ImageFillLayerView
              key={layer.id || idx}
              layer={layer}
              w={w}
              h={h}
              clipId={clipId}
              forExport={asGroup}
              onScrollOffsetChange={
                !asGroup && onImageScrollOffsetChange
                  ? (nextX, nextY) => onImageScrollOffsetChange(layer.id, nextX, nextY)
                  : undefined
              }
            />
          )
        }
        if (layer.type === 'gradient') {
          const grad = layer.gradient ?? DEFAULT_GRADIENT
          const gradId = `geo-grad-${safeId}-${idx}`
          const sortedStops = [...grad.stops].sort((a, b) => a.position - b.position)
          const linearCoords = getSvgLinearGradientCoords(grad.angle)
          return (
            <g key={layer.id || idx}>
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
                  <linearGradient id={gradId} {...linearCoords}>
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
              {renderGeoElement(shape, style, {
                fill: `url(#${gradId})`,
                fillOpacity: layerOpacity,
                stroke: 'none',
              })}
            </g>
          )
        }
        return (
          <g key={layer.id || idx}>
            {renderGeoElement(shape, style, {
              fill: layer.color,
              fillOpacity: layerOpacity,
              stroke: 'none',
            })}
          </g>
        )
      })}
      {hasStroke && strokePos !== 'outside' ? strokeBody : null}
    </>
  )

  if (asGroup) {
    return <g>{inner}</g>
  }

  return (
    <SVGContainer
      style={{
        overflow: 'visible',
      }}
    >
      {inner}
    </SVGContainer>
  )
}

export function NativeGeoBody({
  util,
  shape,
}: {
  util: GeoShapeUtil
  shape: TLGeoShape
}) {
  return <>{GeoShapeUtil.prototype.component.call(util, shape)}</>
}

export interface ArrowBreakPoint {
  id: string
  x: number
  y: number
}

function toRgbaColor(hex: string, opacity: number): string {
  if (opacity >= 100) return hex
  const { r, g, b } = hexToRgb(hex)
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(100, opacity)) / 100})`
}

function buildArrowheadPath(
  tip: { x: number; y: number },
  from: { x: number; y: number },
  size: number,
  kind: string
): string | null {
  if (kind === 'none') return null
  const dx = tip.x - from.x
  const dy = tip.y - from.y
  const len = Math.hypot(dx, dy)
  if (len < 0.001) return null
  const ux = dx / len
  const uy = dy / len
  const px = -uy
  const py = ux
  const headLen = Math.max(8, size * 4.5)
  const headHalfW = headLen * 0.45
  const baseX = tip.x - ux * headLen
  const baseY = tip.y - uy * headLen
  const leftX = baseX + px * headHalfW
  const leftY = baseY + py * headHalfW
  const rightX = baseX - px * headHalfW
  const rightY = baseY - py * headHalfW
  if (kind === 'triangle') {
    return `M ${leftX} ${leftY} L ${tip.x} ${tip.y} L ${rightX} ${rightY} Z`
  }
  return `M ${leftX} ${leftY} L ${tip.x} ${tip.y} L ${rightX} ${rightY}`
}

export function NativeArrowBody({
  util,
  shape,
}: {
  util: ArrowShapeUtil
  shape: TLArrowShape
}) {
  return <>{ArrowShapeUtil.prototype.component.call(util, shape)}</>
}

export function CustomArrowBody({
  shape,
  breakPoints,
}: {
  shape: TLArrowShape
  breakPoints: ArrowBreakPoint[]
}) {
  const style = getResolvedFigumaStyle(shape)
  const hasStroke = style.strokeVisible && style.strokeWidth > 0
  const strokeColor = hasStroke
    ? toRgbaColor(style.strokeColor, style.strokeOpacity)
    : 'transparent'
  const strokeWidth = hasStroke ? style.strokeWidth : 0
  const dashArray = hasStroke ? getStrokeDashArray(style.strokeStyle, strokeWidth) : undefined
  const pts = [shape.props.start, ...breakPoints, shape.props.end]
  const lineD = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ')
  const startHead = buildArrowheadPath(
    pts[0],
    pts[1],
    Math.max(2, strokeWidth),
    shape.props.arrowheadStart
  )
  const endHead = buildArrowheadPath(
    pts[pts.length - 1],
    pts[pts.length - 2],
    Math.max(2, strokeWidth),
    shape.props.arrowheadEnd
  )

  return (
    <SVGContainer
      style={{
        mixBlendMode: style.blendMode,
        overflow: 'visible',
      }}
    >
      <path
        d={lineD}
        fill="none"
        stroke={strokeColor}
        strokeWidth={strokeWidth}
        strokeDasharray={dashArray}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {startHead ? (
        <path
          d={startHead}
          fill={shape.props.arrowheadStart === 'triangle' ? strokeColor : 'none'}
          stroke={strokeColor}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ) : null}
      {endHead ? (
        <path
          d={endHead}
          fill={shape.props.arrowheadEnd === 'triangle' ? strokeColor : 'none'}
          stroke={strokeColor}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ) : null}
    </SVGContainer>
  )
}

export function FrameSvgContent({
  shape,
  forExport = false,
  onImageScrollOffsetChange,
}: {
  shape: TLFrameShape
  forExport?: boolean
  onImageScrollOffsetChange?: (layerId: string, nextX: number, nextY: number) => void
}) {
  const style = getResolvedFigumaStyle(shape)
  const { w, h } = shape.props
  const { tl, tr, br, bl, isUniform } = getClampedCornerRadii(style, w, h)
  const rectPath = isUniform ? null : buildRoundedRectPath(w, h, tl, tr, br, bl)
  const safeId = shape.id.replace(/[^a-zA-Z0-9_-]/g, '')
  const clipId = `frame-clip-${safeId}`
  const visibleFills = [...style.fills].reverse().filter((f) => f.visible)
  const hasAnyImageFill = visibleFills.some((f) => f.type === 'image' && Boolean(f.imageSrc))

  const hasStroke = style.strokeVisible && style.strokeWidth > 0
  const hasGradientStroke = hasStroke && style.strokeType === 'gradient'
  const strokeGradId = `frame-stroke-grad-${safeId}`
  const stroke = hasGradientStroke
    ? `url(#${strokeGradId})`
    : hasStroke
      ? style.strokeColor
      : 'none'
  const strokeOpacity = style.strokeOpacity / 100
  const strokePos = style.strokePosition ?? 'center'
  const strokeWidth = hasStroke
    ? strokePos === 'center'
      ? style.strokeWidth
      : style.strokeWidth * 2
    : 0
  const strokeDasharray = hasStroke
    ? getStrokeDashArray(
        style.strokeStyle,
        style.strokeWidth,
        style.strokeDashLength,
        style.strokeDashGap
      )
    : undefined
  const strokeLinecap = style.strokeStyle === 'dotted' ? 'round' : style.strokeCap
  const strokeLinejoin = style.strokeJoin
  const needsClipPath = hasAnyImageFill || (hasStroke && strokePos === 'inside')

  const frameStrokeEl = hasStroke ? (
    rectPath ? (
      <path
        d={rectPath}
        fill="none"
        stroke={stroke}
        strokeOpacity={strokeOpacity}
        strokeWidth={strokeWidth}
        strokeDasharray={strokeDasharray}
        strokeLinecap={strokeLinecap}
        strokeLinejoin={strokeLinejoin}
        clipPath={strokePos === 'inside' ? `url(#${clipId})` : undefined}
        vectorEffect={forExport ? undefined : 'non-scaling-stroke'}
      />
    ) : (
      <rect
        x={0}
        y={0}
        width={w}
        height={h}
        rx={tl}
        ry={tl}
        fill="none"
        stroke={stroke}
        strokeOpacity={strokeOpacity}
        strokeWidth={strokeWidth}
        strokeDasharray={strokeDasharray}
        strokeLinecap={strokeLinecap}
        strokeLinejoin={strokeLinejoin}
        clipPath={strokePos === 'inside' ? `url(#${clipId})` : undefined}
        vectorEffect={forExport ? undefined : 'non-scaling-stroke'}
      />
    )
  ) : null

  return (
    <>
      {needsClipPath && (
        <defs>
          <clipPath id={clipId}>
            {rectPath ? (
              <path d={rectPath} />
            ) : (
              <rect x={0} y={0} width={w} height={h} rx={tl} ry={tl} />
            )}
          </clipPath>
        </defs>
      )}
      {hasGradientStroke && (
        <defs>
          {style.strokeGradient.type === 'radial' ? (
            <radialGradient id={strokeGradId} cx="50%" cy="50%" r="50%">
              {[...style.strokeGradient.stops]
                .sort((a, b) => a.position - b.position)
                .map((s) => (
                  <stop
                    key={s.id}
                    offset={`${s.position}%`}
                    stopColor={s.color}
                    stopOpacity={s.opacity / 100}
                  />
                ))}
            </radialGradient>
          ) : (
            <linearGradient
              id={strokeGradId}
              {...getSvgLinearGradientCoords(style.strokeGradient.angle)}
            >
              {[...style.strokeGradient.stops]
                .sort((a, b) => a.position - b.position)
                .map((s) => (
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
      {strokePos === 'outside' ? frameStrokeEl : null}
      {visibleFills.map((layer, idx) => {
        const layerOpacity = layer.opacity / 100
        if (layer.type === 'image' && layer.imageSrc) {
          return (
            <ImageFillLayerView
              key={layer.id || idx}
              layer={layer}
              w={w}
              h={h}
              clipId={clipId}
              forExport={forExport}
              onScrollOffsetChange={
                !forExport && onImageScrollOffsetChange
                  ? (nextX, nextY) => onImageScrollOffsetChange(layer.id, nextX, nextY)
                  : undefined
              }
            />
          )
        }
        if (layer.type === 'gradient') {
          const grad = layer.gradient ?? DEFAULT_GRADIENT
          const gradId = `frame-grad-${safeId}-${idx}`
          const sortedStops = [...grad.stops].sort((a, b) => a.position - b.position)
          const linearCoords = getSvgLinearGradientCoords(grad.angle)
          return (
            <g key={layer.id || idx}>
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
                  <linearGradient id={gradId} {...linearCoords}>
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
              {rectPath ? (
                <path d={rectPath} fill={`url(#${gradId})`} fillOpacity={layerOpacity} />
              ) : (
                <rect
                  x={0}
                  y={0}
                  width={w}
                  height={h}
                  rx={tl}
                  ry={tl}
                  fill={`url(#${gradId})`}
                  fillOpacity={layerOpacity}
                />
              )}
            </g>
          )
        }
        return rectPath ? (
          <path
            key={layer.id || idx}
            d={rectPath}
            fill={layer.color}
            fillOpacity={layerOpacity}
          />
        ) : (
          <rect
            key={layer.id || idx}
            x={0}
            y={0}
            width={w}
            height={h}
            rx={tl}
            ry={tl}
            fill={layer.color}
            fillOpacity={layerOpacity}
          />
        )
      })}
      {strokePos !== 'outside' ? frameStrokeEl : null}
    </>
  )
}

