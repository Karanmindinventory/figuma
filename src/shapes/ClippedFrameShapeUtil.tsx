import { FrameShapeUtil, SVGContainer, type TLFrameShape } from 'tldraw'
import {
  getFigumaMeta,
  getResolvedFigumaStyle,
  getStrokeDashArray,
} from '../utils/figumaStyle'
import { getFullBoundsSnapGeometry } from './SmartSnapShapeUtils'

export class ClippedFrameShapeUtil extends FrameShapeUtil {
  override shouldClipChild(): boolean {
    return true
  }

  override getBoundsSnapGeometry(shape: Parameters<FrameShapeUtil['getBoundsSnapGeometry']>[0]) {
    return getFullBoundsSnapGeometry(this.editor, shape)
  }

  override component(shape: TLFrameShape) {
    const base = super.component(shape)
    const figuma = getFigumaMeta(shape)
    if (!figuma) return base

    const style = getResolvedFigumaStyle(shape)
    const { w, h } = shape.props
    const r = Math.max(0, Math.min(style.cornerRadius, w / 2, h / 2))
    const fill = style.fillVisible ? style.fillColor : 'none'
    const fillOpacity = style.fillOpacity / 100
    const hasStroke = style.strokeVisible && style.strokeWidth > 0
    const stroke = hasStroke ? style.strokeColor : 'none'
    const strokeOpacity = style.strokeOpacity / 100
    const strokeWidth = hasStroke ? style.strokeWidth : 0
    const strokeDasharray = hasStroke
      ? getStrokeDashArray(style.strokeStyle, strokeWidth)
      : undefined

    return (
      <>
        <div className="figuma-custom-frame-base">{base}</div>
        <SVGContainer
          style={{
            mixBlendMode: style.blendMode,
            overflow: 'visible',
            pointerEvents: 'none',
          }}
        >
          <rect
            x={0}
            y={0}
            width={w}
            height={h}
            rx={r}
            ry={r}
            fill={fill}
            fillOpacity={fillOpacity}
            stroke={stroke}
            strokeOpacity={strokeOpacity}
            strokeWidth={strokeWidth}
            strokeDasharray={strokeDasharray}
            strokeLinecap={style.strokeStyle === 'dotted' ? 'round' : 'butt'}
            vectorEffect="non-scaling-stroke"
          />
        </SVGContainer>
      </>
    )
  }
}

