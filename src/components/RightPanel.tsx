import { useCallback, useEffect, useRef, useState } from 'react'
import { track, useEditor, type JsonObject, type TLShape, type TLShapePartial } from 'tldraw'
import {
  AlignBottomIcon,
  AlignCenterHorizontalIcon,
  AlignCenterVerticalIcon,
  AlignLeftIcon,
  AlignRightIcon,
  AlignTopIcon,
  AngleIcon,
  ConstrainProportionsIcon,
  CornerRadiusIcon,
  DashedLineIcon,
  DistributeHorizontalIcon,
  DistributeVerticalIcon,
  DottedLineIcon,
  EyeClosedIcon,
  EyeOpenIcon,
  FlipHorizontalIcon,
  FlipVerticalIcon,
  MinusIcon,
  OpacityIcon,
  PlusIcon,
  Rotate90Icon,
  SolidLineIcon,
  StrokeWeightIcon,
} from '../svg/element'
import {
  alignSelection,
  canAlignSelection,
  canDistributeSelection,
  distributeSelection,
  getParentFrame,
  type AlignOperation,
} from '../utils/alignment'
import {
  degToRad,
  getResolvedFigumaStyle,
  normalizeHex,
  radToDeg,
  updateShapesFigumaMeta,
  type FigumaStrokeStyle,
} from '../utils/figumaStyle'
import { ColorPickerPopover } from './ColorPickerPopover'
import './RightPanel.css'

const ALIGN_ACTIONS: {
  op: AlignOperation
  label: string
  shortcut: string
  key: string
  Icon: typeof AlignLeftIcon
}[] = [
    { op: 'left', label: 'Align left', shortcut: 'Alt+A', key: 'a', Icon: AlignLeftIcon },
    {
      op: 'center-horizontal',
      label: 'Align horizontal centers',
      shortcut: 'Alt+H',
      key: 'h',
      Icon: AlignCenterHorizontalIcon,
    },
    { op: 'right', label: 'Align right', shortcut: 'Alt+D', key: 'd', Icon: AlignRightIcon },
    { op: 'top', label: 'Align top', shortcut: 'Alt+W', key: 'w', Icon: AlignTopIcon },
    {
      op: 'center-vertical',
      label: 'Align vertical centers',
      shortcut: 'Alt+V',
      key: 'v',
      Icon: AlignCenterVerticalIcon,
    },
    { op: 'bottom', label: 'Align bottom', shortcut: 'Alt+S', key: 's', Icon: AlignBottomIcon },
  ]

function formatNum(n: number, decimals = 2): string {
  const factor = Math.pow(10, decimals)
  const rounded = Math.round(n * factor) / factor
  return Object.is(rounded, -0) ? '0' : String(rounded)
}

interface PageBackgroundState {
  color: string
  opacity: number
  visible: boolean
}

const DEFAULT_PAGE_BACKGROUND: PageBackgroundState = {
  color: '#AAAAAA',
  opacity: 100,
  visible: true,
}

function getPageBackground(meta: JsonObject | undefined): PageBackgroundState {
  const raw = meta?.figumaBackground
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return DEFAULT_PAGE_BACKGROUND
  }
  const record = raw as Record<string, unknown>
  const color =
    typeof record.color === 'string'
      ? (normalizeHex(record.color) ?? DEFAULT_PAGE_BACKGROUND.color)
      : DEFAULT_PAGE_BACKGROUND.color
  const opacity =
    typeof record.opacity === 'number'
      ? Math.max(0, Math.min(100, Math.round(record.opacity)))
      : DEFAULT_PAGE_BACKGROUND.opacity
  const visible =
    typeof record.visible === 'boolean' ? record.visible : DEFAULT_PAGE_BACKGROUND.visible
  return { color, opacity, visible }
}

function resolvePageBackgroundCss(bg: PageBackgroundState): string {
  if (!bg.visible || bg.opacity <= 0) return 'transparent'
  if (bg.opacity >= 100) return bg.color
  const clean = bg.color.replace('#', '')
  const r = parseInt(clean.slice(0, 2), 16)
  const g = parseInt(clean.slice(2, 4), 16)
  const b = parseInt(clean.slice(4, 6), 16)
  return `rgba(${r}, ${g}, ${b}, ${bg.opacity / 100})`
}

function getSelectionTitle(shapes: TLShape[]): string {
  if (shapes.length > 1) return `${shapes.length} layers`
  const s = shapes[0]
  if (!s) return 'Design'
  if (s.type === 'geo') {
    const geo = (s.props as { geo?: string }).geo ?? 'rectangle'
    return geo.charAt(0).toUpperCase() + geo.slice(1).replace('-', ' ')
  }
  return s.type.charAt(0).toUpperCase() + s.type.slice(1)
}

interface NumericFieldProps {
  prefix: React.ReactNode
  value: number
  suffix?: string
  min?: number
  max?: number
  step?: number
  decimals?: number
  disabled?: boolean
  ariaLabel: string
  onCommit: (val: number) => void
}

function NumericField({
  prefix,
  value,
  suffix,
  min,
  max,
  step = 1,
  decimals = 2,
  disabled = false,
  ariaLabel,
  onCommit,
}: NumericFieldProps) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const scrubStartRef = useRef<{ x: number; initial: number } | null>(null)

  const clampVal = useCallback(
    (v: number) => {
      let out = v
      if (min !== undefined) out = Math.max(min, out)
      if (max !== undefined) out = Math.min(max, out)
      return out
    },
    [min, max]
  )

  const commitDraft = useCallback(
    (raw: string) => {
      const parsed = parseFloat(raw)
      if (!Number.isNaN(parsed) && Number.isFinite(parsed)) {
        onCommit(clampVal(parsed))
      }
      setEditing(false)
    },
    [clampVal, onCommit]
  )

  return (
    <div className={`figuma-num-field ${disabled ? 'is-disabled' : ''}`}>
      <span
        className="figuma-num-prefix"
        onPointerDown={(e) => {
          if (disabled) return
          e.preventDefault()
          e.currentTarget.setPointerCapture(e.pointerId)
          scrubStartRef.current = { x: e.clientX, initial: value }
        }}
        onPointerMove={(e) => {
          if (!scrubStartRef.current || e.buttons !== 1) return
          const dx = e.clientX - scrubStartRef.current.x
          const mult = e.shiftKey ? 10 : 1
          const next = clampVal(scrubStartRef.current.initial + Math.round(dx * 0.5) * step * mult)
          onCommit(next)
        }}
        onPointerUp={() => {
          scrubStartRef.current = null
        }}
      >
        {prefix}
      </span>
      <input
        type="text"
        inputMode="decimal"
        className="figuma-num-input"
        aria-label={ariaLabel}
        disabled={disabled}
        value={editing ? draft : formatNum(value, decimals)}
        onFocus={(e) => {
          setEditing(true)
          setDraft(formatNum(value, decimals))
          e.currentTarget.select()
        }}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => commitDraft(draft)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            commitDraft(draft)
            e.currentTarget.blur()
          } else if (e.key === 'Escape') {
            setEditing(false)
            e.currentTarget.blur()
          } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault()
            const mult = e.shiftKey ? 10 : 1
            const delta = (e.key === 'ArrowUp' ? 1 : -1) * step * mult
            const base = editing ? parseFloat(draft) || value : value
            const next = clampVal(base + delta)
            setDraft(formatNum(next, decimals))
            onCommit(next)
          }
        }}
      />
      {suffix ? <span className="figuma-num-suffix">{suffix}</span> : null}
    </div>
  )
}

const TrackedRightPanel = track(function RightPanelInner() {
  const editor = useEditor()
  const selectedIds = editor.getSelectedShapeIds()
  const selectedShapes = editor.getSelectedShapes()

  const [constrainProportions, setConstrainProportions] = useState(false)
  const [activePicker, setActivePicker] = useState<'fill' | 'stroke' | 'page' | null>(null)
  const lastNonZeroOpacityRef = useRef<number>(100)

  const currentPage = editor.getCurrentPage()
  const pageBg = getPageBackground(currentPage.meta)
  const pageBgCss = resolvePageBackgroundCss(pageBg)
  const [pageHexDraft, setPageHexDraft] = useState(() => pageBg.color.replace('#', ''))
  const [prevPageColor, setPrevPageColor] = useState(pageBg.color)

  if (pageBg.color !== prevPageColor) {
    setPrevPageColor(pageBg.color)
    setPageHexDraft(pageBg.color.replace('#', ''))
  }

  useEffect(() => {
    const root = document.documentElement
    root.style.setProperty('--figuma-page-bg', pageBgCss)
    return () => {
      root.style.removeProperty('--figuma-page-bg')
    }
  }, [pageBgCss])

  const updatePageBackground = useCallback(
    (patch: Partial<PageBackgroundState>) => {
      const next: PageBackgroundState = { ...pageBg, ...patch }
      editor.updatePage({
        id: currentPage.id,
        meta: {
          ...currentPage.meta,
          figumaBackground: next as unknown as JsonObject,
        },
      })
    },
    [currentPage.id, currentPage.meta, editor, pageBg]
  )

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!e.altKey || e.metaKey || e.ctrlKey) return
      const target = e.target as HTMLElement | null
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return
      }
      if (!canAlignSelection(editor)) return

      const key = e.key.toLowerCase()
      const action = ALIGN_ACTIONS.find((a) => a.key === key)
      if (!action) return

      e.preventDefault()
      alignSelection(editor, action.op)
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [editor])

  useEffect(() => {
    setActivePicker((prev) => {
      if (selectedIds.length === 0) return prev === 'page' ? prev : null
      return prev === 'page' ? null : prev
    })
  }, [selectedIds.length])

  if (selectedShapes.length === 0) {
    return (
      <aside
        className="figuma-right-panel figuma-right-panel--empty"
        onPointerDown={(e) => e.stopPropagation()}
        aria-label="Design Inspector"
      >
        <div className="figuma-panel-header">
          <span className="figuma-panel-title">Design</span>
        </div>

        <section className="figuma-section figuma-section--last">
          <div className="figuma-section-title">Page</div>
          <div className="figuma-page-bg-row">
            <button
              type="button"
              className="figuma-page-swatch"
              title="Pick page background color"
              aria-label="Pick page background color"
              onClick={() =>
                setActivePicker((prev) => (prev === 'page' ? null : 'page'))
              }
            >
              <span
                className="figuma-page-swatch-fill"
                style={{
                  backgroundColor: pageBg.visible ? pageBg.color : 'transparent',
                  opacity: pageBg.visible ? pageBg.opacity / 100 : 0,
                }}
              />
            </button>

            <div className={`figuma-page-bg-meta ${!pageBg.visible ? 'is-hidden' : ''}`}>
              <input
                type="text"
                className="figuma-page-hex-input"
                value={pageHexDraft}
                maxLength={6}
                aria-label="Page background hex color"
                onChange={(e) => {
                  const val = e.target.value.toUpperCase()
                  setPageHexDraft(val)
                  const norm = normalizeHex(val)
                  if (norm) {
                    updatePageBackground({ color: norm, visible: true })
                  }
                }}
                onBlur={() => setPageHexDraft(pageBg.color.replace('#', ''))}
              />
              <span className="figuma-page-bg-sub">
                {pageBg.visible ? `${pageBg.opacity}% - Solid` : 'Transparent'}
              </span>
            </div>

            <button
              type="button"
              className="figuma-icon-btn"
              title={pageBg.visible ? 'Hide page background' : 'Show page background'}
              aria-label={pageBg.visible ? 'Hide page background' : 'Show page background'}
              aria-pressed={pageBg.visible}
              onClick={() => {
                if (pageBg.visible) {
                  setActivePicker(null)
                }
                updatePageBackground({ visible: !pageBg.visible })
              }}
            >
              {pageBg.visible ? <EyeOpenIcon /> : <EyeClosedIcon />}
            </button>
          </div>
        </section>

        {activePicker === 'page' ? (
          <ColorPickerPopover
            key="page"
            title="Page"
            color={pageBg.color}
            opacity={pageBg.opacity}
            onChange={(c, op) =>
              updatePageBackground({ color: c, opacity: op, visible: true })
            }
            onClose={() => setActivePicker(null)}
          />
        ) : null}
      </aside>
    )
  }

  const primary = selectedShapes[0]
  const style = getResolvedFigumaStyle(primary)
  const props = primary.props as Record<string, unknown>

  const xVal = primary.x
  const yVal = primary.y
  const rotDeg = radToDeg(primary.rotation)
  const wVal = typeof props.w === 'number' ? props.w : editor.getShapePageBounds(primary)?.width ?? 100
  const hVal = typeof props.h === 'number' ? props.h : editor.getShapePageBounds(primary)?.height ?? 100
  const hasDimensions = typeof props.w === 'number' && typeof props.h === 'number'

  const opacityPct = Math.round(primary.opacity * 100)
  if (opacityPct > 0) {
    lastNonZeroOpacityRef.current = opacityPct
  }

  const supportsCornerRadius = selectedShapes.some(
    (s) => s.type === 'frame' || s.type === 'geo'
  )

  const alignEnabled = canAlignSelection(editor)
  const distributeEnabled = canDistributeSelection(editor)

  let contextLabel = ''
  if (selectedIds.length >= 2) {
    contextLabel = `${selectedIds.length} selected`
  } else if (getParentFrame(editor, primary)) {
    contextLabel = 'In frame'
  }

  const updatePosition = (axis: 'x' | 'y', nextVal: number) => {
    editor.markHistoryStoppingPoint(`pos-${axis}`)
    editor.updateShapes(
      selectedShapes.map((s) => ({
        id: s.id,
        type: s.type,
        [axis]: nextVal,
      }))
    )
  }

  const updateRotation = (nextDeg: number) => {
    const targetRad = degToRad(nextDeg)
    const delta = targetRad - primary.rotation
    if (Math.abs(delta) < 1e-6) return
    editor.markHistoryStoppingPoint('rotate')
    editor.rotateShapesBy(selectedIds, delta)
  }

  const rotateBy90 = () => {
    editor.markHistoryStoppingPoint('rotate-90')
    editor.rotateShapesBy(selectedIds, Math.PI / 2)
  }

  const updateScale = (axis: 'x' | 'y', nextScale: number) => {
    if (Math.abs(nextScale) < 0.01) return
    editor.markHistoryStoppingPoint(`scale-${axis}`)
    editor.updateShapes(
      selectedShapes.map((s) => {
        const sProps = s.props as Record<string, unknown>
        const resolved = getResolvedFigumaStyle(s)
        const prevScale = axis === 'x' ? resolved.scaleX : resolved.scaleY
        const ratio = Math.abs(nextScale) / Math.max(0.01, Math.abs(prevScale))
        const dimKey = axis === 'x' ? 'w' : 'h'
        const flipKey = axis === 'x' ? 'flipX' : 'flipY'
        const curDim = typeof sProps[dimKey] === 'number' ? (sProps[dimKey] as number) : undefined

        const nextProps: Record<string, unknown> = {}
        if (curDim !== undefined) {
          nextProps[dimKey] = Math.max(1, Math.round(curDim * ratio * 100) / 100)
        }
        if (flipKey in sProps) {
          nextProps[flipKey] = nextScale < 0
        }

        return {
          id: s.id,
          type: s.type,
          props: nextProps,
          meta: {
            ...s.meta,
            figuma: {
              ...resolved,
              [axis === 'x' ? 'scaleX' : 'scaleY']: nextScale,
            } as unknown as JsonObject,
          },
        }
      }) as unknown as TLShapePartial[]
    )
  }

  const toggleFlip = (axis: 'x' | 'y') => {
    editor.markHistoryStoppingPoint(`flip-${axis}`)
    editor.updateShapes(
      selectedShapes.map((s) => {
        const resolved = getResolvedFigumaStyle(s)
        const sProps = s.props as Record<string, unknown>
        const flipKey = axis === 'x' ? 'flipX' : 'flipY'
        const curScale = axis === 'x' ? resolved.scaleX : resolved.scaleY
        const nextScale = -curScale
        const nextProps: Record<string, unknown> = {}
        if (flipKey in sProps) {
          nextProps[flipKey] = !sProps[flipKey]
        }
        return {
          id: s.id,
          type: s.type,
          props: nextProps,
          meta: {
            ...s.meta,
            figuma: {
              ...resolved,
              [axis === 'x' ? 'scaleX' : 'scaleY']: nextScale,
            } as unknown as JsonObject,
          },
        }
      }) as unknown as TLShapePartial[]
    )
  }

  const updateDimension = (dim: 'w' | 'h', nextVal: number) => {
    const safeVal = Math.max(1, nextVal)
    editor.markHistoryStoppingPoint(`dim-${dim}`)
    editor.updateShapes(
      selectedShapes.map((s) => {
        const sProps = s.props as Record<string, unknown>
        if (typeof sProps.w !== 'number' || typeof sProps.h !== 'number') {
          return { id: s.id, type: s.type }
        }
        if (constrainProportions) {
          const ratio = dim === 'w' ? safeVal / sProps.w : safeVal / sProps.h
          return {
            id: s.id,
            type: s.type,
            props: {
              w: dim === 'w' ? safeVal : Math.max(1, Math.round(sProps.h * ratio * 100) / 100),
              h: dim === 'h' ? safeVal : Math.max(1, Math.round(sProps.w * ratio * 100) / 100),
            },
          }
        }
        return {
          id: s.id,
          type: s.type,
          props: { [dim]: safeVal },
        }
      }) as unknown as TLShapePartial[]
    )
  }

  const updateOpacity = (pct: number) => {
    const clamped = Math.max(0, Math.min(100, pct))
    editor.markHistoryStoppingPoint('opacity')
    editor.updateShapes(
      selectedShapes.map((s) => ({
        id: s.id,
        type: s.type,
        opacity: clamped / 100,
      }))
    )
  }

  return (
    <aside
      className="figuma-right-panel"
      onPointerDown={(e) => e.stopPropagation()}
      aria-label="Design Inspector"
    >
      {/* Header */}
      <div className="figuma-panel-header">
        <span className="figuma-panel-title">{getSelectionTitle(selectedShapes)}</span>
        {contextLabel ? <span className="figuma-panel-badge">{contextLabel}</span> : null}
      </div>

      <div className="figuma-panel-scroll">
        {/* Alignment & Position */}
        <section className="figuma-section">
          <div className="figuma-sublabel">Alignment</div>
          <div className="figuma-align-grid">
            {ALIGN_ACTIONS.map(({ op, label, shortcut, Icon }) => (
              <button
                key={op}
                type="button"
                className="figuma-icon-btn"
                disabled={!alignEnabled}
                title={`${label} (${shortcut})`}
                aria-label={label}
                onClick={() => alignSelection(editor, op)}
              >
                <Icon />
              </button>
            ))}
            <button
              type="button"
              className="figuma-icon-btn"
              disabled={!distributeEnabled}
              title="Distribute horizontal spacing"
              aria-label="Distribute horizontal spacing"
              onClick={() => distributeSelection(editor, 'horizontal')}
            >
              <DistributeHorizontalIcon />
            </button>
            <button
              type="button"
              className="figuma-icon-btn"
              disabled={!distributeEnabled}
              title="Distribute vertical spacing"
              aria-label="Distribute vertical spacing"
              onClick={() => distributeSelection(editor, 'vertical')}
            >
              <DistributeVerticalIcon />
            </button>
          </div>

          <div className="figuma-sublabel">Position</div>
          <div className="figuma-two-col">
            <NumericField
              prefix="X"
              value={xVal}
              ariaLabel="X position"
              onCommit={(v) => updatePosition('x', v)}
            />
            <NumericField
              prefix="Y"
              value={yVal}
              ariaLabel="Y position"
              onCommit={(v) => updatePosition('y', v)}
            />
          </div>

          <div className="figuma-sublabel">Scale</div>
          <div className="figuma-two-col">
            <NumericField
              prefix="SX"
              value={style.scaleX}
              step={0.1}
              ariaLabel="Horizontal scale"
              onCommit={(v) => updateScale('x', v)}
            />
            <NumericField
              prefix="SY"
              value={style.scaleY}
              step={0.1}
              ariaLabel="Vertical scale"
              onCommit={(v) => updateScale('y', v)}
            />
          </div>

          <div className="figuma-sublabel">Rotation</div>
          <div className="figuma-row-with-actions">
            <NumericField
              prefix={<AngleIcon />}
              value={rotDeg}
              suffix="°"
              ariaLabel="Rotation in degrees"
              onCommit={updateRotation}
            />
            <div className="figuma-action-group">
              <button
                type="button"
                className="figuma-icon-btn"
                title="Rotate 90° clockwise"
                aria-label="Rotate 90 degrees"
                onClick={rotateBy90}
              >
                <Rotate90Icon />
              </button>
              <button
                type="button"
                className="figuma-icon-btn"
                title="Flip horizontal"
                aria-label="Flip horizontal"
                onClick={() => toggleFlip('x')}
              >
                <FlipHorizontalIcon />
              </button>
              <button
                type="button"
                className="figuma-icon-btn"
                title="Flip vertical"
                aria-label="Flip vertical"
                onClick={() => toggleFlip('y')}
              >
                <FlipVerticalIcon />
              </button>
            </div>
          </div>
        </section>

        <section className="figuma-section">
          <div className="figuma-section-title">Layout</div>
          <div className="figuma-sublabel">Dimensions</div>
          <div className="figuma-row-with-lock">
            <div className="figuma-two-col">
              <NumericField
                prefix="W"
                value={wVal}
                min={1}
                disabled={!hasDimensions}
                ariaLabel="Width"
                onCommit={(v) => updateDimension('w', v)}
              />
              <NumericField
                prefix="H"
                value={hVal}
                min={1}
                disabled={!hasDimensions}
                ariaLabel="Height"
                onCommit={(v) => updateDimension('h', v)}
              />
            </div>
            <button
              type="button"
              className={`figuma-icon-btn ${constrainProportions ? 'is-active' : ''}`}
              disabled={!hasDimensions}
              title="Constrain proportions"
              aria-label="Constrain proportions"
              aria-pressed={constrainProportions}
              onClick={() => setConstrainProportions((v) => !v)}
            >
              <ConstrainProportionsIcon locked={constrainProportions} />
            </button>
          </div>
        </section>

        <section className="figuma-section">
          <div className="figuma-section-title">Appearance</div>

          <div className="figuma-sublabel">Opacity</div>
          <div className="figuma-slider-row">
            <div className="figuma-slider-num">
              <NumericField
                prefix={<OpacityIcon />}
                value={opacityPct}
                suffix="%"
                min={0}
                max={100}
                decimals={0}
                ariaLabel="Opacity"
                onCommit={updateOpacity}
              />
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={opacityPct}
              aria-label="Opacity slider"
              className="figuma-range-slider"
              style={{
                background: `linear-gradient(to right, #0d99ff ${opacityPct}%, #e5e5e5 ${opacityPct}%)`,
              }}
              onChange={(e) => updateOpacity(Number(e.target.value))}
            />
            <button
              type="button"
              className="figuma-icon-btn"
              title={opacityPct === 0 ? 'Show layer' : 'Hide layer'}
              aria-label={opacityPct === 0 ? 'Show layer' : 'Hide layer'}
              onClick={() =>
                updateOpacity(opacityPct === 0 ? lastNonZeroOpacityRef.current || 100 : 0)
              }
            >
              {opacityPct === 0 ? <EyeClosedIcon /> : <EyeOpenIcon />}
            </button>
          </div>

          <div className="figuma-sublabel">Corner radius</div>
          <div className="figuma-slider-row">
            <div className="figuma-slider-num">
              <NumericField
                prefix={<CornerRadiusIcon />}
                value={style.cornerRadius}
                min={0}
                decimals={0}
                disabled={!supportsCornerRadius}
                ariaLabel="Corner radius"
                onCommit={(v) =>
                  updateShapesFigumaMeta(
                    editor,
                    selectedShapes,
                    { cornerRadius: Math.max(0, v) },
                    'corner-radius'
                  )
                }
              />
            </div>
            <input
              type="range"
              min={0}
              max={Math.max(64, style.cornerRadius)}
              value={style.cornerRadius}
              disabled={!supportsCornerRadius}
              aria-label="Corner radius slider"
              className="figuma-range-slider"
              style={{
                background: `linear-gradient(to right, #0d99ff ${Math.min(100, (style.cornerRadius / Math.max(64, style.cornerRadius)) * 100)}%, #e5e5e5 ${Math.min(100, (style.cornerRadius / Math.max(64, style.cornerRadius)) * 100)}%)`,
              }}
              onChange={(e) =>
                updateShapesFigumaMeta(
                  editor,
                  selectedShapes,
                  { cornerRadius: Number(e.target.value) },
                  'corner-radius'
                )
              }
            />
          </div>

        </section>

        <section className="figuma-section">
          <div className="figuma-section-header-row">
            <span className="figuma-section-title">Fill</span>
            <button
              type="button"
              className="figuma-icon-btn"
              title={style.fillVisible ? 'Add / reset fill' : 'Add fill'}
              aria-label="Add fill"
              onClick={() =>
                updateShapesFigumaMeta(
                  editor,
                  selectedShapes,
                  { fillVisible: true },
                  'fill-enable'
                )
              }
            >
              <PlusIcon />
            </button>
          </div>

          {style.fillVisible ? (
            <div className="figuma-paint-row">
              <div className="figuma-paint-pill">
                <button
                  type="button"
                  className="figuma-swatch-btn"
                  style={{
                    backgroundColor: style.fillColor,
                    opacity: style.fillOpacity / 100,
                  }}
                  title="Pick fill color"
                  aria-label="Pick fill color"
                  onClick={() =>
                    setActivePicker((prev) => (prev === 'fill' ? null : 'fill'))
                  }
                />
                <input
                  type="text"
                  className="figuma-hex-input"
                  value={style.fillColor.replace('#', '')}
                  maxLength={6}
                  aria-label="Fill hex color"
                  onChange={(e) => {
                    const norm = normalizeHex(e.target.value)
                    if (norm) {
                      updateShapesFigumaMeta(editor, selectedShapes, { fillColor: norm })
                    }
                  }}
                />
                <span className="figuma-paint-divider" />
                <span className="figuma-paint-pct">{style.fillOpacity}%</span>
              </div>
              <button
                type="button"
                className="figuma-icon-btn"
                title="Remove fill"
                aria-label="Remove fill"
                onClick={() => {
                  setActivePicker(null)
                  updateShapesFigumaMeta(
                    editor,
                    selectedShapes,
                    { fillVisible: false },
                    'fill-remove'
                  )
                }}
              >
                <MinusIcon />
              </button>
            </div>
          ) : (
            <p className="figuma-muted-hint">No fill — click + to add</p>
          )}
        </section>

        <section className="figuma-section figuma-section--last">
          <div className="figuma-section-header-row">
            <span className="figuma-section-title">Stroke</span>
            <button
              type="button"
              className="figuma-icon-btn"
              title="Add stroke"
              aria-label="Add stroke"
              onClick={() =>
                updateShapesFigumaMeta(
                  editor,
                  selectedShapes,
                  { strokeVisible: true, strokeWidth: Math.max(1, style.strokeWidth) },
                  'stroke-enable'
                )
              }
            >
              <PlusIcon />
            </button>
          </div>

          {style.strokeVisible ? (
            <>
              <div className="figuma-paint-row">
                <div className="figuma-paint-pill">
                  <button
                    type="button"
                    className="figuma-swatch-btn"
                    style={{
                      backgroundColor: style.strokeColor,
                      opacity: style.strokeOpacity / 100,
                    }}
                    title="Pick stroke color"
                    aria-label="Pick stroke color"
                    onClick={() =>
                      setActivePicker((prev) => (prev === 'stroke' ? null : 'stroke'))
                    }
                  />
                  <input
                    type="text"
                    className="figuma-hex-input"
                    value={style.strokeColor.replace('#', '')}
                    maxLength={6}
                    aria-label="Stroke hex color"
                    onChange={(e) => {
                      const norm = normalizeHex(e.target.value)
                      if (norm) {
                        updateShapesFigumaMeta(editor, selectedShapes, { strokeColor: norm })
                      }
                    }}
                  />
                  <span className="figuma-paint-divider" />
                  <span className="figuma-paint-pct">{style.strokeOpacity}%</span>
                </div>
                <button
                  type="button"
                  className="figuma-icon-btn"
                  title="Remove stroke"
                  aria-label="Remove stroke"
                  onClick={() => {
                    setActivePicker(null)
                    updateShapesFigumaMeta(
                      editor,
                      selectedShapes,
                      { strokeVisible: false },
                      'stroke-remove'
                    )
                  }}
                >
                  <MinusIcon />
                </button>
              </div>

              <div className="figuma-sublabel">Weight</div>
              <div className="figuma-slider-row">
                <div className="figuma-slider-num">
                  <NumericField
                    prefix={<StrokeWeightIcon />}
                    value={style.strokeWidth}
                    min={0}
                    max={64}
                    decimals={1}
                    ariaLabel="Stroke weight"
                    onCommit={(v) =>
                      updateShapesFigumaMeta(
                        editor,
                        selectedShapes,
                        { strokeWidth: Math.max(0, v) },
                        'stroke-width'
                      )
                    }
                  />
                </div>
                <input
                  type="range"
                  min={0}
                  max={24}
                  step={0.5}
                  value={Math.min(24, style.strokeWidth)}
                  aria-label="Stroke weight slider"
                  className="figuma-range-slider"
                  style={{
                    background: `linear-gradient(to right, #0d99ff ${(Math.min(24, style.strokeWidth) / 24) * 100}%, #e5e5e5 ${(Math.min(24, style.strokeWidth) / 24) * 100}%)`,
                  }}
                  onChange={(e) =>
                    updateShapesFigumaMeta(
                      editor,
                      selectedShapes,
                      { strokeWidth: Number(e.target.value) },
                      'stroke-width'
                    )
                  }
                />
              </div>

              <div className="figuma-sublabel">Style</div>
              <div className="figuma-segmented" role="radiogroup" aria-label="Stroke line style">
                {(
                  [
                    { id: 'solid', label: 'Solid', Icon: SolidLineIcon },
                    { id: 'dashed', label: 'Dashed', Icon: DashedLineIcon },
                    { id: 'dotted', label: 'Dotted', Icon: DottedLineIcon },
                  ] as { id: FigumaStrokeStyle; label: string; Icon: typeof SolidLineIcon }[]
                ).map(({ id, label, Icon }) => (
                  <button
                    key={id}
                    type="button"
                    role="radio"
                    aria-checked={style.strokeStyle === id}
                    className={`figuma-seg-btn ${style.strokeStyle === id ? 'is-active' : ''}`}
                    onClick={() =>
                      updateShapesFigumaMeta(
                        editor,
                        selectedShapes,
                        { strokeStyle: id },
                        'stroke-style'
                      )
                    }
                  >
                    <Icon />
                    <span>{label}</span>
                  </button>
                ))}
              </div>
            </>
          ) : (
            <p className="figuma-muted-hint">No stroke — click + to add</p>
          )}
        </section>
      </div>

      {activePicker === 'fill' ? (
        <ColorPickerPopover
          title="Fill"
          color={style.fillColor}
          opacity={style.fillOpacity}
          onChange={(c, op) =>
            updateShapesFigumaMeta(editor, selectedShapes, {
              fillColor: c,
              fillOpacity: op,
              fillVisible: true,
            })
          }
          onClose={() => setActivePicker(null)}
        />
      ) : null}

      {activePicker === 'stroke' ? (
        <ColorPickerPopover
          key="stroke"
          title="Stroke"
          color={style.strokeColor}
          opacity={style.strokeOpacity}
          onChange={(c, op) =>
            updateShapesFigumaMeta(editor, selectedShapes, {
              strokeColor: c,
              strokeOpacity: op,
              strokeVisible: true,
            })
          }
          onClose={() => setActivePicker(null)}
        />
      ) : null}
    </aside>
  )
})

export function RightPanel() {
  return <TrackedRightPanel />
}
