import { useCallback, useEffect, useRef, useState } from 'react'
import { hexToHsv, hsvToHex, normalizeHex } from '../utils/figumaStyle'
import './ColorPickerPopover.css'

const PRESET_SWATCHES = [
  '#FFFFFF',
  '#F4F4F5',
  '#D9D9D9',
  '#9CA3AF',
  '#52525B',
  '#18181B',
  '#000000',
  '#0D99FF',
  '#3B82F6',
  '#6366F1',
  '#8B5CF6',
  '#EC4899',
  '#EF4444',
  '#F97316',
  '#F59E0B',
  '#10B981',
  '#14B8A6',
  '#E0F2FE',
  '#EDE9FE',
  '#FCE7F3',
  '#FEF3C7',
  '#DCFCE7',
]

interface ColorPickerPopoverProps {
  title: string
  color: string
  opacity: number
  onChange: (color: string, opacity: number) => void
  onClose: () => void
}

export function ColorPickerPopover({
  title,
  color,
  opacity,
  onChange,
  onClose,
}: ColorPickerPopoverProps) {
  const [hsv, setHsv] = useState(() => hexToHsv(color))
  const [hexDraft, setHexDraft] = useState(() => color.replace('#', '').toUpperCase())
  const [prevColor, setPrevColor] = useState(color)
  const popoverRef = useRef<HTMLDivElement>(null)
  const svAreaRef = useRef<HTMLDivElement>(null)

  if (color !== prevColor) {
    setPrevColor(color)
    setHsv(hexToHsv(color))
    setHexDraft(color.replace('#', '').toUpperCase())
  }

  useEffect(() => {
    const handlePointerDown = (e: PointerEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        onClose()
      }
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('pointerdown', handlePointerDown)
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown)
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [onClose])

  const updateFromHsv = useCallback(
    (nextHsv: { h: number; s: number; v: number }, nextOpacity = opacity) => {
      setHsv(nextHsv)
      const nextHex = hsvToHex(nextHsv.h, nextHsv.s, nextHsv.v)
      setHexDraft(nextHex.replace('#', ''))
      onChange(nextHex, nextOpacity)
    },
    [onChange, opacity]
  )

  const handleSvPointer = useCallback(
    (clientX: number, clientY: number) => {
      const el = svAreaRef.current
      if (!el) return
      const rect = el.getBoundingClientRect()
      const s = Math.max(0, Math.min(100, ((clientX - rect.left) / rect.width) * 100))
      const v = Math.max(0, Math.min(100, (1 - (clientY - rect.top) / rect.height) * 100))
      updateFromHsv({ h: hsv.h, s, v })
    },
    [hsv.h, updateFromHsv]
  )

  const hueColor = hsvToHex(hsv.h, 100, 100)

  return (
    <div
      ref={popoverRef}
      className="figuma-color-popover"
      onPointerDown={(e) => e.stopPropagation()}
      role="dialog"
      aria-label={`${title} color picker`}
    >
      <div className="figuma-color-popover-header">
        <span className="figuma-color-popover-title">{title}</span>
        <button
          type="button"
          className="figuma-color-popover-close"
          onClick={onClose}
          aria-label="Close color picker"
        >
          ×
        </button>
      </div>

      <div
        ref={svAreaRef}
        className="figuma-color-sv"
        style={{ backgroundColor: hueColor }}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId)
          handleSvPointer(e.clientX, e.clientY)
        }}
        onPointerMove={(e) => {
          if (e.buttons !== 1) return
          handleSvPointer(e.clientX, e.clientY)
        }}
      >
        <div className="figuma-color-sv-white" />
        <div className="figuma-color-sv-black" />
        <div
          className="figuma-color-sv-thumb"
          style={{
            left: `${hsv.s}%`,
            top: `${100 - hsv.v}%`,
            backgroundColor: color,
          }}
        />
      </div>

      <div className="figuma-color-sliders">
        <div className="figuma-color-slider-row">
          <input
            type="range"
            min={0}
            max={359.9}
            step={0.5}
            value={hsv.h}
            aria-label="Hue"
            className="figuma-hue-slider"
            onChange={(e) => {
              const h = parseFloat(e.target.value)
              updateFromHsv({ h, s: hsv.s, v: hsv.v })
            }}
          />
        </div>
        <div className="figuma-color-slider-row">
          <div className="figuma-alpha-track-bg">
            <div
              className="figuma-alpha-track-gradient"
              style={{
                background: `linear-gradient(to right, transparent, ${color})`,
              }}
            />
            <input
              type="range"
              min={0}
              max={100}
              step={1}
              value={opacity}
              aria-label="Color opacity"
              className="figuma-alpha-slider"
              onChange={(e) => onChange(color, parseInt(e.target.value, 10))}
            />
          </div>
        </div>
      </div>

      <div className="figuma-color-inputs">
        <div className="figuma-color-hex-box">
          <span className="figuma-color-hash">#</span>
          <input
            type="text"
            value={hexDraft}
            maxLength={6}
            aria-label="Hex color"
            className="figuma-color-hex-input"
            onChange={(e) => {
              const val = e.target.value.toUpperCase()
              setHexDraft(val)
              const norm = normalizeHex(val)
              if (norm) {
                setHsv(hexToHsv(norm))
                onChange(norm, opacity)
              }
            }}
            onBlur={() => setHexDraft(color.replace('#', '').toUpperCase())}
          />
        </div>
        <div className="figuma-color-alpha-box">
          <input
            type="number"
            min={0}
            max={100}
            value={opacity}
            aria-label="Opacity percentage"
            className="figuma-color-alpha-input"
            onChange={(e) => {
              const val = Math.max(0, Math.min(100, Number(e.target.value) || 0))
              onChange(color, val)
            }}
          />
          <span className="figuma-color-pct">%</span>
        </div>
      </div>

      <div className="figuma-color-swatches">
        {PRESET_SWATCHES.map((swatch) => (
          <button
            key={swatch}
            type="button"
            className={`figuma-color-swatch-btn ${
              swatch.toUpperCase() === color.toUpperCase() ? 'is-selected' : ''
            }`}
            style={{ backgroundColor: swatch }}
            title={swatch}
            aria-label={`Select color ${swatch}`}
            onClick={() => {
              setHsv(hexToHsv(swatch))
              setHexDraft(swatch.replace('#', ''))
              onChange(swatch, opacity)
            }}
          />
        ))}
      </div>
    </div>
  )
}
