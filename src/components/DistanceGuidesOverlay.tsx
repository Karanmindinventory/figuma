import { useEffect, useState } from 'react'
import { Box, track, useEditor, type TLShape, type TLShapeId } from 'tldraw'

interface MeasurementLine {
  x1: number
  y1: number
  x2: number
  y2: number
  label: string
  orientation: 'horizontal' | 'vertical'
}

interface ExtensionLine {
  x1: number
  y1: number
  x2: number
  y2: number
}

interface MeasurementResult {
  targetBounds: Box
  lines: MeasurementLine[]
  extensions: ExtensionLine[]
}

const GUIDE_COLOR = '#f24e1e'
const MIN_DISTANCE_PX = 0.5

function formatPx(value: number): string {
  const rounded = Math.round(value)
  return `${rounded}`
}

function isContainedIn(inner: Box, outer: Box): boolean {
  const eps = 0.01
  return (
    outer.minX <= inner.minX + eps &&
    inner.maxX <= outer.maxX + eps &&
    outer.minY <= inner.minY + eps &&
    inner.maxY <= outer.maxY + eps
  )
}

function computeContainmentLines(inner: Box, outer: Box): MeasurementLine[] {
  const lines: MeasurementLine[] = []
  const left = inner.minX - outer.minX
  const right = outer.maxX - inner.maxX
  const top = inner.minY - outer.minY
  const bottom = outer.maxY - inner.maxY

  if (left >= MIN_DISTANCE_PX) {
    lines.push({
      x1: outer.minX,
      y1: inner.midY,
      x2: inner.minX,
      y2: inner.midY,
      label: formatPx(left),
      orientation: 'horizontal',
    })
  }
  if (right >= MIN_DISTANCE_PX) {
    lines.push({
      x1: inner.maxX,
      y1: inner.midY,
      x2: outer.maxX,
      y2: inner.midY,
      label: formatPx(right),
      orientation: 'horizontal',
    })
  }
  if (top >= MIN_DISTANCE_PX) {
    lines.push({
      x1: inner.midX,
      y1: outer.minY,
      x2: inner.midX,
      y2: inner.minY,
      label: formatPx(top),
      orientation: 'vertical',
    })
  }
  if (bottom >= MIN_DISTANCE_PX) {
    lines.push({
      x1: inner.midX,
      y1: inner.maxY,
      x2: inner.midX,
      y2: outer.maxY,
      label: formatPx(bottom),
      orientation: 'vertical',
    })
  }

  return lines
}

function computeMeasurements(a: Box, b: Box): MeasurementResult {
  if (isContainedIn(a, b)) {
    return {
      targetBounds: b,
      lines: computeContainmentLines(a, b),
      extensions: [],
    }
  }

  if (isContainedIn(b, a)) {
    return {
      targetBounds: b,
      lines: computeContainmentLines(b, a),
      extensions: [],
    }
  }

  const lines: MeasurementLine[] = []
  const extensions: ExtensionLine[] = []

  const vOverlapStart = Math.max(a.minY, b.minY)
  const vOverlapEnd = Math.min(a.maxY, b.maxY)
  const hasVOverlap = vOverlapEnd > vOverlapStart

  const hOverlapStart = Math.max(a.minX, b.minX)
  const hOverlapEnd = Math.min(a.maxX, b.maxX)
  const hasHOverlap = hOverlapEnd > hOverlapStart

  if (a.maxX <= b.minX || b.maxX <= a.minX) {
    const startX = a.maxX <= b.minX ? a.maxX : b.maxX
    const endX = a.maxX <= b.minX ? b.minX : a.minX
    const dist = endX - startX
    if (dist >= MIN_DISTANCE_PX) {
      const y = hasVOverlap ? (vOverlapStart + vOverlapEnd) / 2 : a.midY
      lines.push({
        x1: startX,
        y1: y,
        x2: endX,
        y2: y,
        label: formatPx(dist),
        orientation: 'horizontal',
      })
      if (!hasVOverlap) {
        const edgeX = a.maxX <= b.minX ? b.minX : b.maxX
        const nearestY = y < b.minY ? b.minY : b.maxY
        extensions.push({ x1: edgeX, y1: nearestY, x2: edgeX, y2: y })
      }
    }
  } else if (hasVOverlap) {
    const y = (vOverlapStart + vOverlapEnd) / 2
    const leftDiff = Math.abs(a.minX - b.minX)
    if (leftDiff >= MIN_DISTANCE_PX) {
      lines.push({
        x1: Math.min(a.minX, b.minX),
        y1: y,
        x2: Math.max(a.minX, b.minX),
        y2: y,
        label: formatPx(leftDiff),
        orientation: 'horizontal',
      })
    }
    const rightDiff = Math.abs(a.maxX - b.maxX)
    if (rightDiff >= MIN_DISTANCE_PX) {
      lines.push({
        x1: Math.min(a.maxX, b.maxX),
        y1: y,
        x2: Math.max(a.maxX, b.maxX),
        y2: y,
        label: formatPx(rightDiff),
        orientation: 'horizontal',
      })
    }
  } else {
    const leftDiff = Math.abs(a.minX - b.minX)
    if (leftDiff >= MIN_DISTANCE_PX) {
      const y = a.midY
      lines.push({
        x1: Math.min(a.minX, b.minX),
        y1: y,
        x2: Math.max(a.minX, b.minX),
        y2: y,
        label: formatPx(leftDiff),
        orientation: 'horizontal',
      })
      const extX = b.minX
      const nearestY = y < b.minY ? b.minY : b.maxY
      extensions.push({ x1: extX, y1: nearestY, x2: extX, y2: y })
    }
  }

  if (a.maxY <= b.minY || b.maxY <= a.minY) {
    const startY = a.maxY <= b.minY ? a.maxY : b.maxY
    const endY = a.maxY <= b.minY ? b.minY : a.minY
    const dist = endY - startY
    if (dist >= MIN_DISTANCE_PX) {
      const x = hasHOverlap ? (hOverlapStart + hOverlapEnd) / 2 : a.midX
      lines.push({
        x1: x,
        y1: startY,
        x2: x,
        y2: endY,
        label: formatPx(dist),
        orientation: 'vertical',
      })
      if (!hasHOverlap) {
        const edgeY = a.maxY <= b.minY ? b.minY : b.maxY
        const nearestX = x < b.minX ? b.minX : b.maxX
        extensions.push({ x1: nearestX, y1: edgeY, x2: x, y2: edgeY })
      }
    }
  } else if (hasHOverlap) {
    const x = (hOverlapStart + hOverlapEnd) / 2
    const topDiff = Math.abs(a.minY - b.minY)
    if (topDiff >= MIN_DISTANCE_PX) {
      lines.push({
        x1: x,
        y1: Math.min(a.minY, b.minY),
        x2: x,
        y2: Math.max(a.minY, b.minY),
        label: formatPx(topDiff),
        orientation: 'vertical',
      })
    }
    const bottomDiff = Math.abs(a.maxY - b.maxY)
    if (bottomDiff >= MIN_DISTANCE_PX) {
      lines.push({
        x1: x,
        y1: Math.min(a.maxY, b.maxY),
        x2: x,
        y2: Math.max(a.maxY, b.maxY),
        label: formatPx(bottomDiff),
        orientation: 'vertical',
      })
    }
  } else {
    const topDiff = Math.abs(a.minY - b.minY)
    if (topDiff >= MIN_DISTANCE_PX) {
      const x = a.midX
      lines.push({
        x1: x,
        y1: Math.min(a.minY, b.minY),
        x2: x,
        y2: Math.max(a.minY, b.minY),
        label: formatPx(topDiff),
        orientation: 'vertical',
      })
      const extY = b.minY
      const nearestX = x < b.minX ? b.minX : b.maxX
      extensions.push({ x1: nearestX, y1: extY, x2: x, y2: extY })
    }
  }

  return {
    targetBounds: b,
    lines,
    extensions,
  }
}

export const DistanceGuidesOverlay = track(function DistanceGuidesOverlayInner() {
  const editor = useEditor()
  const [altHeld, setAltHeld] = useState(false)

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Alt' || e.altKey) {
        setAltHeld(true)
      }
    }
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'Alt' || !e.altKey) {
        setAltHeld(false)
      }
    }
    const onBlur = () => setAltHeld(false)

    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', onBlur)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', onBlur)
    }
  }, [])

  const isAltActive = altHeld || editor.inputs.getAltKey()
  if (!isAltActive) return null

  if (editor.inputs.getIsDragging() && !editor.isIn('select.resizing')) return null

  const selectedIds = editor.getSelectedShapeIds()
  if (selectedIds.length === 0) return null

  const selectionBounds = editor.getSelectionPageBounds()
  if (!selectionBounds) return null

  const excludedIds = new Set<TLShapeId>(selectedIds)
  for (const id of selectedIds) {
    const descendants = editor.getShapeAndDescendantIds([id])
    for (const descId of descendants) {
      excludedIds.add(descId)
    }
  }

  const pointerPage = editor.inputs.getCurrentPagePoint()
  const shapesAtPoint = editor.getShapesAtPoint(pointerPage, {
    hitInside: true,
    margin: 0,
  })

  let targetShape: TLShape | undefined = shapesAtPoint.find(
    (shape) => !excludedIds.has(shape.id)
  )

  // If hovering empty space (or only selected shapes) and selection is inside a frame,
  // measure against the nearest ancestor frame just like Figma.
  if (!targetShape && selectedIds.length >= 1) {
    const firstShape = editor.getShape(selectedIds[0])
    if (firstShape) {
      let parentId = firstShape.parentId
      while (parentId && parentId !== editor.getCurrentPageId()) {
        const parent = editor.getShape(parentId as TLShapeId)
        if (!parent) break
        if (editor.isShapeFrameLike(parent) && !excludedIds.has(parent.id)) {
          targetShape = parent
          break
        }
        parentId = parent.parentId
      }
    }
  }

  if (!targetShape) return null

  const targetBounds = editor.getShapePageBounds(targetShape)
  if (!targetBounds) return null

  const { lines, extensions } = computeMeasurements(selectionBounds, targetBounds)
  if (lines.length === 0) return null

  const targetTopLeft = editor.pageToViewport({ x: targetBounds.minX, y: targetBounds.minY })
  const targetBottomRight = editor.pageToViewport({ x: targetBounds.maxX, y: targetBounds.maxY })

  return (
    <svg
      style={{
        position: 'fixed',
        inset: 0,
        width: '100%',
        height: '100%',
        pointerEvents: 'none',
        overflow: 'visible',
      }}
      aria-hidden="true"
    >
      {/* Target element highlight outline */}
      <rect
        x={targetTopLeft.x}
        y={targetTopLeft.y}
        width={Math.max(0, targetBottomRight.x - targetTopLeft.x)}
        height={Math.max(0, targetBottomRight.y - targetTopLeft.y)}
        fill="none"
        stroke={GUIDE_COLOR}
        strokeWidth={1}
        strokeOpacity={0.65}
      />

      {/* Dashed extension lines when shapes don't overlap on an axis */}
      {extensions.map((ext, idx) => {
        const p1 = editor.pageToViewport({ x: ext.x1, y: ext.y1 })
        const p2 = editor.pageToViewport({ x: ext.x2, y: ext.y2 })
        return (
          <line
            key={`ext-${idx}`}
            x1={p1.x}
            y1={p1.y}
            x2={p2.x}
            y2={p2.y}
            stroke={GUIDE_COLOR}
            strokeWidth={1}
            strokeDasharray="3 3"
            strokeOpacity={0.8}
          />
        )
      })}

      {/* Distance measurement lines & pixel badges */}
      {lines.map((line, idx) => {
        const p1 = editor.pageToViewport({ x: line.x1, y: line.y1 })
        const p2 = editor.pageToViewport({ x: line.x2, y: line.y2 })
        const midX = (p1.x + p2.x) / 2
        const midY = (p1.y + p2.y) / 2

        const labelWidth = Math.max(20, line.label.length * 7 + 10)
        const labelHeight = 16

        // Offset badge slightly if line is very short in screen space
        const screenLen = Math.hypot(p2.x - p1.x, p2.y - p1.y)
        const badgeY =
          line.orientation === 'horizontal' && screenLen < labelWidth + 8
            ? midY - 14
            : midY
        const badgeX =
          line.orientation === 'vertical' && screenLen < labelHeight + 8
            ? midX + labelWidth / 2 + 6
            : midX

        // End caps (ticks)
        const tick = 3
        return (
          <g key={`line-${idx}`}>
            <line
              x1={p1.x}
              y1={p1.y}
              x2={p2.x}
              y2={p2.y}
              stroke={GUIDE_COLOR}
              strokeWidth={1}
            />
            {line.orientation === 'horizontal' ? (
              <>
                <line x1={p1.x} y1={p1.y - tick} x2={p1.x} y2={p1.y + tick} stroke={GUIDE_COLOR} strokeWidth={1} />
                <line x1={p2.x} y1={p2.y - tick} x2={p2.x} y2={p2.y + tick} stroke={GUIDE_COLOR} strokeWidth={1} />
              </>
            ) : (
              <>
                <line x1={p1.x - tick} y1={p1.y} x2={p1.x + tick} y2={p1.y} stroke={GUIDE_COLOR} strokeWidth={1} />
                <line x1={p2.x - tick} y1={p2.y} x2={p2.x + tick} y2={p2.y} stroke={GUIDE_COLOR} strokeWidth={1} />
              </>
            )}
            <rect
              x={badgeX - labelWidth / 2}
              y={badgeY - labelHeight / 2}
              width={labelWidth}
              height={labelHeight}
              rx={3}
              fill={GUIDE_COLOR}
            />
            <text
              x={badgeX}
              y={badgeY}
              fill="#ffffff"
              fontSize={10}
              fontWeight={600}
              fontFamily="Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
              textAnchor="middle"
              dominantBaseline="central"
            >
              {line.label}
            </text>
          </g>
        )
      })}
    </svg>
  )
})
