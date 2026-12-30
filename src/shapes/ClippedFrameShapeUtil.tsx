import { FrameShapeUtil, SVGContainer, type TLFrameShape } from 'tldraw'
import { updateShapeImageScrollOffset } from '../utils/figumaStyle'
import { FrameSvgContent } from './GeoShapeViews'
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
    return (
      <>
        <div className="figuma-custom-frame-base">{base}</div>
        <SVGContainer
          style={{
            overflow: 'visible',
            pointerEvents: 'none',
          }}
        >
          <FrameSvgContent
            shape={shape}
            onImageScrollOffsetChange={(layerId, nextX, nextY) =>
              updateShapeImageScrollOffset(this.editor, shape.id, nextX, nextY, layerId)
            }
          />
        </SVGContainer>
      </>
    )
  }

  override toSvg(shape: TLFrameShape) {
    return (
      <g>
        <FrameSvgContent shape={shape} forExport />
      </g>
    )
  }
}
