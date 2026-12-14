import { ArrowShapeUtil, GeoShapeUtil, SVGContainer, type TLArrowShape, type TLGeoShape } from 'tldraw'
import {
  buildRoundedPolygonPath,
  getPolygonPointsList,
  getResolvedFigumaStyle,
  getStarPointsList,
  getStrokeDashArray,
  hexToRgb,
} from '../utils/figumaStyle'

function renderGeoElement(
  shape: TLGeoShape,
  cornerRadius: number,
  svgProps: Record<string, unknown>
): React.ReactNode {
  const { w, h, geo, flipX, flipY } = shape.props
  const sx = flipX ? -1 : 1
  const sy = flipY ? -1 : 1
  const flipTransform =
    flipX || flipY
      ? `translate(${flipX ? w : 0}, ${flipY ? h : 0}) scale(${sx}, ${sy})`
      : undefined

  let element: React.ReactNode
  switch (geo) {
    case 'rectangle': {
      const r = Math.max(0, Math.min(cornerRadius, w / 2, h / 2))
      element = <rect x={0} y={0} width={w} height={h} rx={r} ry={r} {...svgProps} />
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

export function CustomGeoBody({ shape }: { shape: TLGeoShape }) {
  const style = getResolvedFigumaStyle(shape)

  const fill = style.fillVisible ? style.fillColor : 'none'
  const fillOpacity = style.fillOpacity / 100
  const hasStroke = style.strokeVisible && style.strokeWidth > 0
  const stroke = hasStroke ? style.strokeColor : 'none'
  const strokeOpacity = style.strokeOpacity / 100
  const strokeWidth = hasStroke ? style.strokeWidth : 0
  const strokeDasharray = hasStroke
    ? getStrokeDashArray(style.strokeStyle, strokeWidth)
    : undefined
  const strokeLinecap = style.strokeStyle === 'dotted' ? 'round' : 'butt'
  const strokeLinejoin = style.strokeStyle === 'dotted' ? 'round' : 'miter'

  const commonProps = {
    fill,
    fillOpacity,
    stroke,
    strokeOpacity,
    strokeWidth,
    strokeDasharray,
    strokeLinecap: strokeLinecap as 'round' | 'butt',
    strokeLinejoin: strokeLinejoin as 'round' | 'miter',
    vectorEffect: 'non-scaling-stroke' as const,
  }

  const body = renderGeoElement(shape, style.cornerRadius, commonProps)
  if (!body) return null

  return (
    <SVGContainer
      style={{
        mixBlendMode: style.blendMode,
        overflow: 'visible',
      }}
    >
      {body}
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

