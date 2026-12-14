import {
  ArrowShapeUtil,
  BookmarkShapeUtil,
  DrawShapeUtil,
  EmbedShapeUtil,
  GeoShapeUtil,
  Group2d,
  ImageShapeUtil,
  LineShapeUtil,
  NoteShapeUtil,
  Polyline2d,
  TextShapeUtil,
  Vec,
  VideoShapeUtil,
  getIndexBetween,
  sortByIndex,
  type BoundsSnapGeometry,
  type Editor,
  type JsonObject,
  type TLArrowShape,
  type TLDrawShape,
  type TLGeoShape,
  type TLHandle,
  type TLHandleDragInfo,
  type TLLineShape,
  type TLShape,
  type TLShapePartial,
} from 'tldraw'
import {
  buildRoundedPolygonPath,
  getFigumaMeta,
  getPolygonPointsList,
  getResolvedFigumaStyle,
  getStarPointsList,
  hexToRgb,
} from '../utils/figumaStyle'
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
      const r = Math.max(0, Math.min(style.cornerRadius, w / 2, h / 2))
      const path = new Path2D()
      path.roundRect(0, 0, w, h, r)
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
      return <CustomGeoBody shape={shape} />
    }
    return <NativeGeoBody util={this} shape={shape} />
  }

  override getIndicatorPath(shape: TLGeoShape): Path2D | undefined {
    if (CUSTOM_GEO_TYPES.has(shape.props.geo)) {
      return getCustomGeoIndicatorPath(shape)
    }
    return super.getIndicatorPath(shape)
  }
}

export class SmartTextShapeUtil extends TextShapeUtil {
  override getBoundsSnapGeometry(shape: Parameters<TextShapeUtil['getBoundsSnapGeometry']>[0]) {
    return getFullBoundsSnapGeometry(this.editor, shape)
  }
}

export class SmartNoteShapeUtil extends NoteShapeUtil {
  override getBoundsSnapGeometry(shape: Parameters<NoteShapeUtil['getBoundsSnapGeometry']>[0]) {
    return getFullBoundsSnapGeometry(this.editor, shape)
  }
}

export class SmartImageShapeUtil extends ImageShapeUtil {
  override getBoundsSnapGeometry(shape: Parameters<ImageShapeUtil['getBoundsSnapGeometry']>[0]) {
    return getFullBoundsSnapGeometry(this.editor, shape)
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
    const figuma = getFigumaMeta(shape)
    if (!figuma) return {}
    const style = getResolvedFigumaStyle(shape)
    const strokeColor =
      !style.strokeVisible || style.strokeWidth <= 0
        ? 'transparent'
        : toRgbaColor(style.strokeColor, style.strokeOpacity)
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
    const figuma = getFigumaMeta(shape)
    if (!figuma) return {}
    const style = getResolvedFigumaStyle(shape)
    const strokeColor =
      !style.strokeVisible || style.strokeWidth <= 0
        ? 'transparent'
        : toRgbaColor(style.strokeColor, style.strokeOpacity)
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
    const figuma = getFigumaMeta(shape)
    if (!figuma) return {}
    const style = getResolvedFigumaStyle(shape)
    const strokeColor =
      !style.strokeVisible || style.strokeWidth <= 0
        ? 'transparent'
        : toRgbaColor(style.strokeColor, style.strokeOpacity)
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
