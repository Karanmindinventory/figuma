import { useId } from 'react'
import { useEditor, useValue } from 'tldraw'

/**
 * Minimum camera zoom level (6 = 600%) at which the 1px pixel grid appears.
 * Below this threshold the grid unmounts completely for zero rendering overhead.
 */
export const PIXEL_GRID_MIN_ZOOM = 6

const PIXEL_GRID_STROKE = 'rgba(128, 128, 128, 0.24)'

function PixelGridLayer() {
  const editor = useEditor()
  const rawId = useId()
  const patternId = `figuma-pixel-grid-${rawId.replace(/:/g, '')}`
  const { x, y, z } = useValue('pixel-grid-camera', () => editor.getCamera(), [editor])

  const step = z
  const modX = (x * z) % step
  const modY = (y * z) % step
  const offsetX = modX < 0 ? modX + step : modX
  const offsetY = modY < 0 ? modY + step : modY

  return (
    <svg
      className="figuma-pixel-grid"
      width="100%"
      height="100%"
      aria-hidden="true"
      style={{
        position: 'absolute',
        inset: 0,
        pointerEvents: 'none',
        shapeRendering: 'crispEdges',
      }}
    >
      <defs>
        <pattern
          id={patternId}
          x={offsetX}
          y={offsetY}
          width={step}
          height={step}
          patternUnits="userSpaceOnUse"
        >
          <path
            d={`M ${step} 0.5 L 0.5 0.5 0.5 ${step}`}
            fill="none"
            stroke={PIXEL_GRID_STROKE}
            strokeWidth={1}
          />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#${patternId})`} />
    </svg>
  )
}

export function PixelGridOverlay() {
  const editor = useEditor()
  const isVisible = useValue(
    'pixel-grid-visible',
    () => editor.getCamera().z >= PIXEL_GRID_MIN_ZOOM,
    [editor]
  )

  if (!isVisible) return null
  return <PixelGridLayer />
}

