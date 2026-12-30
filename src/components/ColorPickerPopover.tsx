import { useCallback, useEffect, useRef, useState } from 'react'
import {
  buildCssGradient,
  DEFAULT_GRADIENT,
  DEFAULT_IMAGE_ADJUST,
  getImageFilterCss,
  hexToHsv,
  hsvToHex,
  normalizeHex,
  type FigumaFillType,
  type FigumaGradient,
  type FigumaGradientStop,
  type FigumaGradientType,
  type FigumaImageAdjust,
  type FigumaImageFit,
} from '../utils/figumaStyle'
import {
  copyImageSrcToClipboard,
  readBlobAsDataUrl,
  readImageFromClipboard,
} from '../utils/imageClipboard'
import './ColorPickerPopover.css'

export function HexInput({
  value,
  className,
  ariaLabel,
  onCommit,
}: {
  value: string
  className?: string
  ariaLabel: string
  onCommit: (hex: string) => void
}) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const cleanValue = value.replace('#', '').toUpperCase()

  return (
    <input
      type="text"
      maxLength={6}
      className={className}
      aria-label={ariaLabel}
      value={editing ? draft : cleanValue}
      onClick={(e) => e.stopPropagation()}
      onFocus={(e) => {
        setEditing(true)
        setDraft(cleanValue)
        e.currentTarget.select()
      }}
      onChange={(e) => {
        const val = e.target.value.replace(/[^0-9a-fA-F]/g, '').toUpperCase().slice(0, 6)
        setDraft(val)
        const norm = normalizeHex(val)
        if (norm) {
          onCommit(norm)
        }
      }}
      onBlur={() => setEditing(false)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.currentTarget.blur()
        } else if (e.key === 'Escape') {
          e.stopPropagation()
          setEditing(false)
          e.currentTarget.blur()
        }
      }}
    />
  )
}

export function PercentInput({
  value,
  className,
  ariaLabel,
  onCommit,
  min = 0,
  max = 100,
}: {
  value: number
  className?: string
  ariaLabel: string
  onCommit: (val: number) => void
  min?: number
  max?: number
}) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const rounded = Math.round(value)

  const clampVal = (n: number) => Math.max(min, Math.min(max, n))

  return (
    <input
      type="text"
      inputMode="numeric"
      maxLength={3}
      className={className}
      aria-label={ariaLabel}
      value={editing ? draft : String(rounded)}
      onClick={(e) => e.stopPropagation()}
      onFocus={(e) => {
        setEditing(true)
        setDraft(String(rounded))
        e.currentTarget.select()
      }}
      onChange={(e) => {
        const digits = e.target.value.replace(/[^0-9]/g, '').slice(0, 3)
        setDraft(digits)
        if (digits !== '') {
          const parsed = parseInt(digits, 10)
          if (!Number.isNaN(parsed)) {
            onCommit(clampVal(parsed))
          }
        }
      }}
      onBlur={() => setEditing(false)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.currentTarget.blur()
        } else if (e.key === 'Escape') {
          e.stopPropagation()
          setEditing(false)
          e.currentTarget.blur()
        } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          e.preventDefault()
          const step = e.shiftKey ? 10 : 1
          const base = editing && draft !== '' ? parseInt(draft, 10) || rounded : rounded
          const next = clampVal(base + (e.key === 'ArrowUp' ? step : -step))
          setDraft(String(next))
          onCommit(next)
        }
      }}
    />
  )
}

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
  supportsGradient?: boolean
  supportsImageFill?: boolean
  fillType?: FigumaFillType
  gradient?: FigumaGradient
  onGradientChange?: (gradient: FigumaGradient, fillOpacity?: number) => void
  imageSrc?: string
  imageFit?: FigumaImageFit
  imageAdjust?: FigumaImageAdjust
  imageOffsetX?: number
  imageOffsetY?: number
  imageScale?: number
  onImageChange?: (patch: {
    fillType?: FigumaFillType
    fillImageSrc?: string
    fillImageFit?: FigumaImageFit
    fillImageAdjust?: FigumaImageAdjust
    fillImageOffsetX?: number
    fillImageOffsetY?: number
    fillImageScale?: number
    fillOpacity?: number
  }) => void
}

const IMAGE_ADJUST_FIELDS: { key: keyof FigumaImageAdjust; label: string }[] = [
  { key: 'exposure', label: 'Exposure' },
  { key: 'contrast', label: 'Contrast' },
  { key: 'saturation', label: 'Saturation' },
  { key: 'temperature', label: 'Temperature' },
  { key: 'tint', label: 'Tint' },
]

export function ColorPickerPopover({
  title,
  color,
  opacity,
  onChange,
  onClose,
  supportsGradient = false,
  supportsImageFill = false,
  fillType = 'solid',
  gradient = DEFAULT_GRADIENT,
  onGradientChange,
  imageSrc = '',
  imageFit = 'cover',
  imageAdjust = DEFAULT_IMAGE_ADJUST,
  imageOffsetX = 50,
  imageOffsetY = 50,
  imageScale = 100,
  onImageChange,
}: ColorPickerPopoverProps) {
  const showGradientTab = supportsGradient || supportsImageFill
  const [hsv, setHsv] = useState(() => hexToHsv(color))
  const [hexDraft, setHexDraft] = useState(() => color.replace('#', '').toUpperCase())
  const [prevColor, setPrevColor] = useState(color)
  const [activeTab, setActiveTab] = useState<FigumaFillType>(
    showGradientTab ? fillType : 'solid'
  )
  const [activeStopId, setActiveStopId] = useState<string>(
    () => gradient.stops[0]?.id ?? 'stop-0'
  )
  const [imageStatus, setImageStatus] = useState<string>('')
  const popoverRef = useRef<HTMLDivElement>(null)
  const svAreaRef = useRef<HTMLDivElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const gradBarRef = useRef<HTMLDivElement>(null)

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

      {showGradientTab && (
        <div className="figuma-picker-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'solid'}
            className={`figuma-picker-tab ${activeTab === 'solid' ? 'is-active' : ''}`}
            onClick={() => {
              setActiveTab('solid')
              onChange(color, opacity)
            }}
          >
            Solid
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'gradient'}
            className={`figuma-picker-tab ${activeTab === 'gradient' ? 'is-active' : ''}`}
            onClick={() => {
              setActiveTab('gradient')
              onGradientChange?.(gradient)
            }}
          >
            Gradient
          </button>
          {supportsImageFill && (
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'image'}
              className={`figuma-picker-tab ${activeTab === 'image' ? 'is-active' : ''}`}
              onClick={() => {
                setActiveTab('image')
                onImageChange?.({ fillType: 'image' })
              }}
            >
              Image
            </button>
          )}
        </div>
      )}

      {showGradientTab && activeTab === 'gradient' ? (
        <div className="figuma-gradient-panel">
          <div className="figuma-gradient-top">
            <select
              className="figuma-gradient-type-select"
              value={gradient.type}
              aria-label="Gradient type"
              onChange={(e) =>
                onGradientChange?.({
                  ...gradient,
                  type: e.target.value as FigumaGradientType,
                })
              }
            >
              <option value="linear">Linear</option>
              <option value="radial">Radial</option>
            </select>
            <div className="figuma-gradient-top-actions">
              <button
                type="button"
                className="figuma-gradient-icon-btn"
                title="Reverse gradient stops"
                aria-label="Reverse gradient stops"
                onClick={() =>
                  onGradientChange?.({
                    ...gradient,
                    stops: gradient.stops.map((s) => ({
                      ...s,
                      position: 100 - s.position,
                    })),
                  })
                }
              >
                ⇄
              </button>
              <button
                type="button"
                className="figuma-gradient-icon-btn"
                title={`Rotate 90° (${gradient.angle}°)`}
                aria-label="Rotate gradient 90 degrees"
                onClick={() =>
                  onGradientChange?.({
                    ...gradient,
                    angle: (gradient.angle + 90) % 360,
                  })
                }
              >
                ↻
              </button>
            </div>
          </div>

          <div className="figuma-gradient-bar-wrap">
            {gradient.stops.map((stop) => {
              const isSelected = stop.id === activeStopId
              return (
                <button
                  key={stop.id}
                  type="button"
                  className={`figuma-gradient-handle ${isSelected ? 'is-active' : ''}`}
                  style={{ left: `${stop.position}%` }}
                  aria-label={`Gradient stop at ${stop.position}%`}
                  onPointerDown={(e) => {
                    e.stopPropagation()
                    setActiveStopId(stop.id)
                    const bar = gradBarRef.current
                    if (!bar) return
                    const targetEl = e.currentTarget
                    targetEl.setPointerCapture(e.pointerId)
                    const updatePos = (clientX: number) => {
                      const rect = bar.getBoundingClientRect()
                      const pct = Math.round(
                        Math.max(0, Math.min(100, ((clientX - rect.left) / rect.width) * 100))
                      )
                      onGradientChange?.({
                        ...gradient,
                        stops: gradient.stops.map((s) =>
                          s.id === stop.id ? { ...s, position: pct } : s
                        ),
                      })
                    }
                    const onMove = (ev: PointerEvent) => updatePos(ev.clientX)
                    const onUp = () => {
                      window.removeEventListener('pointermove', onMove)
                      window.removeEventListener('pointerup', onUp)
                    }
                    window.addEventListener('pointermove', onMove)
                    window.addEventListener('pointerup', onUp)
                  }}
                >
                  <span
                    className="figuma-gradient-handle-swatch"
                    style={{ backgroundColor: stop.color }}
                  />
                </button>
              )
            })}

            <div
              ref={gradBarRef}
              className="figuma-gradient-bar"
              onClick={(e) => {
                const rect = e.currentTarget.getBoundingClientRect()
                const pct = Math.round(
                  Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100))
                )
                const newStop: FigumaGradientStop = {
                  id: `stop-${Date.now().toString(36)}`,
                  position: pct,
                  color: '#888888',
                  opacity: 100,
                }
                setActiveStopId(newStop.id)
                onGradientChange?.({
                  ...gradient,
                  stops: [...gradient.stops, newStop],
                })
              }}
            >
              <div
                className="figuma-gradient-bar-fill"
                style={{ background: buildCssGradient(gradient, true) }}
              />
            </div>
          </div>

          <div className="figuma-gradient-stops-header">
            <span>Stops</span>
            <button
              type="button"
              className="figuma-gradient-icon-btn"
              title="Add stop"
              aria-label="Add gradient stop"
              onClick={() => {
                const newStop: FigumaGradientStop = {
                  id: `stop-${Date.now().toString(36)}`,
                  position: 50,
                  color: '#888888',
                  opacity: 100,
                }
                setActiveStopId(newStop.id)
                onGradientChange?.({
                  ...gradient,
                  stops: [...gradient.stops, newStop],
                })
              }}
            >
              +
            </button>
          </div>

          <div className="figuma-gradient-stops-list">
            {[...gradient.stops]
              .sort((a, b) => a.position - b.position)
              .map((stop) => {
                const isSelected = stop.id === activeStopId
                return (
                  <div
                    key={stop.id}
                    className={`figuma-gradient-stop-row ${isSelected ? 'is-active' : ''}`}
                    onClick={() => setActiveStopId(stop.id)}
                  >
                    <PercentInput
                      className="figuma-gradient-stop-pos"
                      value={stop.position}
                      ariaLabel="Stop position percentage"
                      onCommit={(val) =>
                        onGradientChange?.({
                          ...gradient,
                          stops: gradient.stops.map((s) =>
                            s.id === stop.id ? { ...s, position: val } : s
                          ),
                        })
                      }
                    />

                    <div className="figuma-gradient-stop-pill">
                      <span
                        className="figuma-gradient-stop-color-wrap"
                        style={{ backgroundColor: stop.color }}
                      >
                        <input
                          type="color"
                          className="figuma-gradient-stop-color-input"
                          value={stop.color}
                          aria-label="Pick stop color"
                          onChange={(e) => {
                            const nextColor = e.target.value.toUpperCase()
                            onGradientChange?.({
                              ...gradient,
                              stops: gradient.stops.map((s) =>
                                s.id === stop.id ? { ...s, color: nextColor } : s
                              ),
                            })
                          }}
                        />
                      </span>
                      <HexInput
                        className="figuma-gradient-stop-hex"
                        value={stop.color}
                        ariaLabel="Stop hex color"
                        onCommit={(norm) =>
                          onGradientChange?.({
                            ...gradient,
                            stops: gradient.stops.map((s) =>
                              s.id === stop.id ? { ...s, color: norm } : s
                            ),
                          })
                        }
                      />
                      <PercentInput
                        className="figuma-gradient-stop-op"
                        value={stop.opacity}
                        ariaLabel="Stop opacity"
                        onCommit={(op) =>
                          onGradientChange?.({
                            ...gradient,
                            stops: gradient.stops.map((s) =>
                              s.id === stop.id ? { ...s, opacity: op } : s
                            ),
                          })
                        }
                      />
                      <span className="figuma-gradient-stop-pct">%</span>
                    </div>

                    <button
                      type="button"
                      className="figuma-gradient-stop-remove"
                      disabled={gradient.stops.length <= 2}
                      title="Remove stop"
                      aria-label="Remove stop"
                      onClick={(e) => {
                        e.stopPropagation()
                        if (gradient.stops.length <= 2) return
                        const remaining = gradient.stops.filter((s) => s.id !== stop.id)
                        if (activeStopId === stop.id && remaining[0]) {
                          setActiveStopId(remaining[0].id)
                        }
                        onGradientChange?.({
                          ...gradient,
                          stops: remaining,
                        })
                      }}
                    >
                      −
                    </button>
                  </div>
                )
              })}
          </div>

          <div className="figuma-image-adjust-row" style={{ gridTemplateColumns: '56px 1fr 36px' }}>
            <span className="figuma-image-adjust-label">Opacity</span>
            <input
              type="range"
              min={0}
              max={100}
              step={1}
              value={opacity}
              aria-label="Gradient opacity"
              className="figuma-image-adjust-slider"
              onChange={(e) =>
                onGradientChange?.(gradient, parseInt(e.target.value, 10))
              }
            />
            <span className="figuma-image-adjust-val">{opacity}%</span>
          </div>
        </div>
      ) : supportsImageFill && activeTab === 'image' ? (
        <div className="figuma-image-panel">
          <div
            className="figuma-image-preview"
            style={{
              cursor:
                imageSrc && (imageFit === 'cover' || imageFit === 'scroll')
                  ? 'grab'
                  : 'default',
            }}
            onPointerDown={(e) => {
              if (!imageSrc || (imageFit !== 'cover' && imageFit !== 'scroll')) return
              e.preventDefault()
              const startX = e.clientX
              const startY = e.clientY
              const initX = imageOffsetX
              const initY = imageOffsetY
              const target = e.currentTarget
              target.setPointerCapture(e.pointerId)
              const onMove = (ev: PointerEvent) => {
                const dx = ev.clientX - startX
                const dy = ev.clientY - startY
                const nextX = Math.max(0, Math.min(100, Math.round(initX - dx * 0.5)))
                const nextY = Math.max(0, Math.min(100, Math.round(initY - dy * 0.5)))
                onImageChange?.({
                  fillImageOffsetX: nextX,
                  fillImageOffsetY: nextY,
                })
              }
              const onUp = () => {
                window.removeEventListener('pointermove', onMove)
                window.removeEventListener('pointerup', onUp)
              }
              window.addEventListener('pointermove', onMove)
              window.addEventListener('pointerup', onUp)
            }}
          >
            {imageSrc ? (
              <div
                className="figuma-image-preview-fill"
                style={{
                  opacity: opacity / 100,
                  backgroundImage: `url(${imageSrc})`,
                  backgroundSize:
                    imageFit === 'contain'
                      ? 'contain'
                      : imageFit === 'tile'
                        ? 'auto'
                        : imageFit === 'scroll'
                          ? `${imageScale}%`
                          : imageScale !== 100
                            ? `${imageScale}%`
                            : 'cover',
                  backgroundRepeat: imageFit === 'tile' ? 'repeat' : 'no-repeat',
                  backgroundPosition:
                    imageFit === 'cover' || imageFit === 'scroll'
                      ? `${imageOffsetX}% ${imageOffsetY}%`
                      : 'center',
                  filter: getImageFilterCss(imageAdjust),
                }}
              />
            ) : (
              <span className="figuma-image-empty">Upload or paste an image</span>
            )}
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            style={{ display: 'none' }}
            onChange={async (e) => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (!file) return
              try {
                const src = await readBlobAsDataUrl(file)
                onImageChange?.({ fillType: 'image', fillImageSrc: src })
                setImageStatus('Image loaded')
              } catch {
                setImageStatus('Failed to load image')
              }
            }}
          />

          <div className="figuma-image-actions">
            <button
              type="button"
              className="figuma-image-btn"
              onClick={() => fileInputRef.current?.click()}
            >
              Upload
            </button>
            <button
              type="button"
              className="figuma-image-btn"
              onClick={async () => {
                const src = await readImageFromClipboard()
                if (src) {
                  onImageChange?.({ fillType: 'image', fillImageSrc: src })
                  setImageStatus('Pasted from clipboard')
                } else {
                  setImageStatus('No image in clipboard')
                }
              }}
            >
              Paste
            </button>
            <button
              type="button"
              className="figuma-image-btn"
              disabled={!imageSrc}
              onClick={async () => {
                if (!imageSrc) return
                const ok = await copyImageSrcToClipboard(imageSrc)
                setImageStatus(ok ? 'Copied to clipboard' : 'Copy failed')
              }}
            >
              Copy
            </button>
          </div>

          {imageStatus ? <div className="figuma-image-status">{imageStatus}</div> : null}

          <div className="figuma-image-fit-row">
            <span className="figuma-image-fit-label">Fit</span>
            <select
              className="figuma-image-fit-select"
              value={imageFit}
              aria-label="Image fit"
              onChange={(e) =>
                onImageChange?.({ fillImageFit: e.target.value as FigumaImageFit })
              }
            >
              <option value="cover">Fill</option>
              <option value="contain">Fit</option>
              <option value="tile">Tile</option>
              <option value="scroll">Scroll</option>
            </select>
          </div>

          {(imageFit === 'scroll' || imageFit === 'cover') && imageSrc ? (
            <div className="figuma-image-adjust-list" style={{ marginTop: 2 }}>
              <div className="figuma-image-adjust-header">
                <span className="figuma-image-fit-label">
                  {imageFit === 'scroll' ? 'Scroll & Zoom' : 'Position & Zoom'}
                </span>
                <button
                  type="button"
                  className="figuma-image-reset-btn"
                  onClick={() =>
                    onImageChange?.({
                      fillImageOffsetX: 50,
                      fillImageOffsetY: 50,
                      fillImageScale: 100,
                    })
                  }
                >
                  Reset
                </button>
              </div>
              <div className="figuma-image-adjust-row">
                <span className="figuma-image-adjust-label">Scroll X</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  value={imageOffsetX}
                  aria-label="Image scroll X"
                  className="figuma-image-adjust-slider"
                  onChange={(e) =>
                    onImageChange?.({ fillImageOffsetX: Number(e.target.value) })
                  }
                />
                <span className="figuma-image-adjust-val">{imageOffsetX}%</span>
              </div>
              <div className="figuma-image-adjust-row">
                <span className="figuma-image-adjust-label">Scroll Y</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  value={imageOffsetY}
                  aria-label="Image scroll Y"
                  className="figuma-image-adjust-slider"
                  onChange={(e) =>
                    onImageChange?.({ fillImageOffsetY: Number(e.target.value) })
                  }
                />
                <span className="figuma-image-adjust-val">{imageOffsetY}%</span>
              </div>
              <div className="figuma-image-adjust-row">
                <span className="figuma-image-adjust-label">Zoom</span>
                <input
                  type="range"
                  min={50}
                  max={300}
                  step={5}
                  value={imageScale}
                  aria-label="Image zoom"
                  className="figuma-image-adjust-slider"
                  onChange={(e) =>
                    onImageChange?.({ fillImageScale: Number(e.target.value) })
                  }
                />
                <span className="figuma-image-adjust-val">{imageScale}%</span>
              </div>
            </div>
          ) : null}

          <div className="figuma-image-adjust-header">
            <span className="figuma-image-fit-label">Adjustments</span>
            <button
              type="button"
              className="figuma-image-reset-btn"
              onClick={() => onImageChange?.({ fillImageAdjust: DEFAULT_IMAGE_ADJUST })}
            >
              Reset
            </button>
          </div>

          <div className="figuma-image-adjust-list">
            {IMAGE_ADJUST_FIELDS.map(({ key, label }) => {
              const val = imageAdjust[key]
              return (
                <div key={key} className="figuma-image-adjust-row">
                  <span className="figuma-image-adjust-label">{label}</span>
                  <input
                    type="range"
                    min={-100}
                    max={100}
                    step={1}
                    value={val}
                    aria-label={label}
                    className="figuma-image-adjust-slider"
                    onChange={(e) =>
                      onImageChange?.({
                        fillImageAdjust: {
                          ...imageAdjust,
                          [key]: parseInt(e.target.value, 10),
                        },
                      })
                    }
                  />
                  <span className="figuma-image-adjust-val">{val}</span>
                </div>
              )
            })}
            <div className="figuma-image-adjust-row">
              <span className="figuma-image-adjust-label">Opacity</span>
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                value={opacity}
                aria-label="Image opacity"
                className="figuma-image-adjust-slider"
                onChange={(e) =>
                  onImageChange?.({ fillOpacity: parseInt(e.target.value, 10) })
                }
              />
              <span className="figuma-image-adjust-val">{opacity}%</span>
            </div>
          </div>
        </div>
      ) : (
        <>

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
              <PercentInput
                value={opacity}
                ariaLabel="Opacity percentage"
                className="figuma-color-alpha-input"
                onCommit={(val) => onChange(color, val)}
              />
              <span className="figuma-color-pct">%</span>
            </div>
          </div>

          <div className="figuma-color-swatches">
            {PRESET_SWATCHES.map((swatch) => (
              <button
                key={swatch}
                type="button"
                className={`figuma-color-swatch-btn ${swatch.toUpperCase() === color.toUpperCase() ? 'is-selected' : ''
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
        </>
      )}
    </div>
  )
}
