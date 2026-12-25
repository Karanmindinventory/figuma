import { useCallback, useEffect, useRef, useState } from 'react'
import {
  track,
  useEditor,
  type Editor,
  type JsonObject,
  type TLShape,
  type TLShapePartial,
} from 'tldraw'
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
  SparklesIcon,
  StrokeWeightIcon,
  TextAlignBottomIcon,
  TextAlignCenterIcon,
  TextAlignLeftIcon,
  TextAlignMiddleIcon,
  TextAlignRightIcon,
  TextAlignTopIcon,
} from '../svg/element'
import {
  alignSelection,
  applyGapToShapes,
  canAlignSelection,
  canDistributeSelection,
  distributeSelection,
  getParentFrame,
  measureGap,
  type AlignOperation,
} from '../utils/alignment'
import {
  buildCssGradient,
  DEFAULT_GRADIENT,
  DEFAULT_IMAGE_ADJUST,
  degToRad,
  getResolvedFigumaStyle,
  normalizeHex,
  radToDeg,
  transformRichTextCase,
  updateShapesFigumaMeta,
  type FigumaFillLayer,
  type FigumaStrokeCap,
  type FigumaStrokeJoin,
  type FigumaStrokePosition,
  type FigumaStrokeStyle,
  type FigumaTextCase,
} from '../utils/figumaStyle'
import { AiChatPanel } from './AiChatPanel'
import { ColorPickerPopover, HexInput, PercentInput } from './ColorPickerPopover'
import { ExportSection } from './ExportSection'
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

function getStyleTargetShapes(editor: Editor, shapes: TLShape[]): TLShape[] {
  const result: TLShape[] = []
  const seen = new Set<TLShape['id']>()
  const visit = (shape: TLShape) => {
    if (shape.type === 'group') {
      const childIds = editor.getSortedChildIdsForParent(shape.id)
      for (const cid of childIds) {
        const child = editor.getShape(cid)
        if (child) visit(child)
      }
      return
    }
    if (!seen.has(shape.id)) {
      seen.add(shape.id)
      result.push(shape)
    }
  }
  for (const s of shapes) visit(s)
  return result.length > 0 ? result : shapes
}

const TrackedRightPanel = track(function RightPanelInner() {
  const editor = useEditor()
  const [rightTab, setRightTab] = useState<'design' | 'ai'>('design')
  const selectedIds = editor.getSelectedShapeIds()
  const selectedShapes = editor.getSelectedShapes()

  const [constrainProportions, setConstrainProportions] = useState(false)
  const [showIndividualCorners, setShowIndividualCorners] = useState(false)
  const [showStrokeAdvanced, setShowStrokeAdvanced] = useState(false)
  const [activePicker, setActivePicker] = useState<'fill' | 'stroke' | 'page' | null>(null)
  const [activeFillIndex, setActiveFillIndex] = useState(0)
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
    const handleOpenAiChat = () => {
      setRightTab('ai')
    }
    window.addEventListener('figuma:open-ai-chat', handleOpenAiChat)
    return () => window.removeEventListener('figuma:open-ai-chat', handleOpenAiChat)
  }, [])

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

  const tabBar = (
    <div className="figuma-panel-tabs" role="tablist" aria-label="Right panel mode">
      <button
        type="button"
        role="tab"
        aria-selected={rightTab === 'design'}
        className={`figuma-panel-tab ${rightTab === 'design' ? 'is-design-active' : ''}`}
        onClick={() => setRightTab('design')}
      >
        Design
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={rightTab === 'ai'}
        className={`figuma-panel-tab ${rightTab === 'ai' ? 'is-active' : ''}`}
        onClick={() => setRightTab('ai')}
      >
        <SparklesIcon size={13} />
        <span>KarMa AI</span>
      </button>
    </div>
  )

  if (rightTab === 'ai') {
    return (
      <aside
        className="figuma-right-panel figuma-right-panel--ai"
        onPointerDown={(e) => e.stopPropagation()}
        aria-label="AI Chat Assistant"
      >
        {tabBar}
        <AiChatPanel />
      </aside>
    )
  }

  if (selectedShapes.length === 0) {
    return (
      <aside
        className="figuma-right-panel figuma-right-panel--empty"
        onPointerDown={(e) => e.stopPropagation()}
        aria-label="Design Inspector"
      >
        {tabBar}
        <div className="figuma-panel-header">
          <span className="figuma-panel-title">Design</span>
        </div>

        <section className="figuma-section">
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
  const styleTargets = getStyleTargetShapes(editor, selectedShapes)
  const style = getResolvedFigumaStyle(styleTargets[0] ?? primary)
  const props = primary.props as Record<string, unknown>

  const xVal = primary.x
  const yVal = primary.y
  const rotDeg = radToDeg(primary.rotation)
  const primaryBounds = editor.getShapePageBounds(primary)
  const wVal =
    primary.type === 'text'
      ? primaryBounds?.width ?? 100
      : typeof props.w === 'number'
        ? props.w
        : primaryBounds?.width ?? 100
  const hVal =
    primary.type === 'text'
      ? primaryBounds?.height ?? 32
      : typeof props.h === 'number'
        ? props.h
        : primaryBounds?.height ?? 100
  const hasDimensions =
    primary.type === 'text' ||
    (typeof props.w === 'number' && typeof props.h === 'number')

  const opacityPct = Math.round(primary.opacity * 100)
  if (opacityPct > 0) {
    lastNonZeroOpacityRef.current = opacityPct
  }
  const isLayerHidden = Boolean(
    (primary.meta as Record<string, unknown> | undefined)?.figumaHidden
  )
  const toggleLayerVisibility = () => {
    const nextHidden = !isLayerHidden
    editor.markHistoryStoppingPoint('toggle-visibility')
    editor.updateShapes(
      selectedShapes.map((s) => ({
        id: s.id,
        type: s.type,
        ...(!nextHidden && s.opacity === 0
          ? { opacity: (lastNonZeroOpacityRef.current || 100) / 100 }
          : {}),
        meta: {
          ...s.meta,
          figumaHidden: nextHidden,
        },
      }))
    )
  }

  const supportsCornerRadius = styleTargets.some(
    (s) => s.type === 'frame' || s.type === 'geo'
  )
  const textTargets = styleTargets.filter((s) => s.type === 'text')
  const hasTextSelection = textTargets.length > 0
  const currentTextAlign =
    hasTextSelection && 'textAlign' in textTargets[0].props
      ? String((textTargets[0].props as { textAlign?: string }).textAlign ?? 'start')
      : 'start'

  const alignEnabled = canAlignSelection(editor)
  const distributeEnabled = canDistributeSelection(editor)

  const gapTargets: TLShape[] =
    selectedShapes.length >= 2
      ? selectedShapes
      : primary.type === 'frame' || primary.type === 'group'
        ? editor
          .getSortedChildIdsForParent(primary.id)
          .map((id) => editor.getShape(id))
          .filter((s): s is TLShape => Boolean(s))
        : []
  const hasGapControls = gapTargets.length >= 2
  const currentRowGap = hasGapControls ? measureGap(editor, gapTargets, 'row') : 0
  const currentColGap = hasGapControls ? measureGap(editor, gapTargets, 'col') : 0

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
        if (s.type === 'text') {
          const bounds = editor.getShapePageBounds(s)
          const curScale =
            typeof (s.props as { scale?: number }).scale === 'number'
              ? ((s.props as { scale?: number }).scale as number)
              : 1
          if (dim === 'w') {
            if (constrainProportions && bounds && bounds.width > 0) {
              const ratio = safeVal / bounds.width
              const nextScale = Math.max(0.2, curScale * ratio)
              return {
                id: s.id,
                type: 'text',
                props: { autoSize: false, w: safeVal / nextScale, scale: nextScale },
                meta: {
                  ...s.meta,
                  figuma: {
                    ...getResolvedFigumaStyle(s),
                    fontSize: Math.round(24 * nextScale),
                  } as unknown as JsonObject,
                },
              }
            }
            return {
              id: s.id,
              type: 'text',
              props: { autoSize: false, w: Math.max(8, safeVal / curScale) },
            }
          }
          const curH = bounds?.height ?? 32
          const ratio = curH > 0 ? safeVal / curH : 1
          const nextScale = Math.max(0.2, curScale * ratio)
          return {
            id: s.id,
            type: 'text',
            props: { scale: nextScale },
            meta: {
              ...s.meta,
              figuma: {
                ...getResolvedFigumaStyle(s),
                fontSize: Math.round(24 * nextScale),
              } as unknown as JsonObject,
            },
          }
        }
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
      {tabBar}
      <div className="figuma-panel-header">
        <span className="figuma-panel-title">{getSelectionTitle(selectedShapes)}</span>
        {contextLabel ? <span className="figuma-panel-badge">{contextLabel}</span> : null}
      </div>

      <div className="figuma-panel-scroll">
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

          {hasGapControls ? (
            <>
              <div className="figuma-sublabel" style={{ marginTop: 8 }}>
                Gap
              </div>
              <div className="figuma-two-col">
                <NumericField
                  prefix="↕"
                  value={currentRowGap}
                  min={0}
                  decimals={0}
                  ariaLabel="Row gap"
                  onCommit={(v) => applyGapToShapes(editor, gapTargets, 'row', Math.max(0, v))}
                />
                <NumericField
                  prefix="↔"
                  value={currentColGap}
                  min={0}
                  decimals={0}
                  ariaLabel="Column gap"
                  onCommit={(v) => applyGapToShapes(editor, gapTargets, 'col', Math.max(0, v))}
                />
              </div>
            </>
          ) : null}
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
              className={`figuma-icon-btn ${isLayerHidden ? 'is-active' : ''}`}
              title={isLayerHidden || opacityPct === 0 ? 'Show layer' : 'Hide layer'}
              aria-label={isLayerHidden || opacityPct === 0 ? 'Show layer' : 'Hide layer'}
              onClick={toggleLayerVisibility}
            >
              {isLayerHidden || opacityPct === 0 ? <EyeClosedIcon /> : <EyeOpenIcon />}
            </button>
          </div>

          <div className="figuma-sublabel">Corner radius</div>
          {(() => {
            const tl = style.cornerRadiusTopLeft ?? style.cornerRadius
            const tr = style.cornerRadiusTopRight ?? style.cornerRadius
            const br = style.cornerRadiusBottomRight ?? style.cornerRadius
            const bl = style.cornerRadiusBottomLeft ?? style.cornerRadius
            const hasMixedCorners = tl !== tr || tr !== br || br !== bl
            const cornersExpanded = showIndividualCorners || hasMixedCorners
            const applyUniformRadius = (val: number) => {
              const r = Math.max(0, val)
              updateShapesFigumaMeta(
                editor,
                styleTargets,
                {
                  cornerRadius: r,
                  cornerRadiusTopLeft: r,
                  cornerRadiusTopRight: r,
                  cornerRadiusBottomRight: r,
                  cornerRadiusBottomLeft: r,
                },
                'corner-radius'
              )
            }
            return (
              <>
                <div className="figuma-slider-row">
                  <div className="figuma-slider-num">
                    <NumericField
                      prefix={<CornerRadiusIcon />}
                      value={style.cornerRadius}
                      min={0}
                      decimals={0}
                      disabled={!supportsCornerRadius}
                      ariaLabel="Corner radius"
                      onCommit={applyUniformRadius}
                    />
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={Math.max(64, style.cornerRadius, tl, tr, br, bl)}
                    value={style.cornerRadius}
                    disabled={!supportsCornerRadius}
                    aria-label="Corner radius slider"
                    className="figuma-range-slider"
                    style={{
                      background: `linear-gradient(to right, #0d99ff ${Math.min(100, (style.cornerRadius / Math.max(64, style.cornerRadius, tl, tr, br, bl)) * 100)}%, #e5e5e5 ${Math.min(100, (style.cornerRadius / Math.max(64, style.cornerRadius, tl, tr, br, bl)) * 100)}%)`,
                    }}
                    onChange={(e) => applyUniformRadius(Number(e.target.value))}
                  />
                  <button
                    type="button"
                    className={`figuma-icon-btn ${cornersExpanded ? 'is-active' : ''}`}
                    title="Independent corners"
                    aria-label="Independent corners"
                    disabled={!supportsCornerRadius}
                    onClick={() => setShowIndividualCorners((prev) => !prev)}
                  >
                    <CornerRadiusIcon />
                  </button>
                </div>

                {cornersExpanded && supportsCornerRadius ? (
                  <div className="figuma-corners-grid">
                    <NumericField
                      prefix={
                        <svg width="11" height="11" viewBox="0 0 12 12" fill="none">
                          <path d="M2.5 9.5V5.5C2.5 3.84315 3.84315 2.5 5.5 2.5H9.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
                        </svg>
                      }
                      value={tl}
                      min={0}
                      decimals={0}
                      ariaLabel="Top left corner radius"
                      onCommit={(v) =>
                        updateShapesFigumaMeta(
                          editor,
                          styleTargets,
                          { cornerRadiusTopLeft: Math.max(0, v) },
                          'corner-radius-tl'
                        )
                      }
                    />
                    <NumericField
                      prefix={
                        <svg width="11" height="11" viewBox="0 0 12 12" fill="none">
                          <path d="M2.5 2.5H6.5C8.15685 2.5 9.5 3.84315 9.5 5.5V9.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
                        </svg>
                      }
                      value={tr}
                      min={0}
                      decimals={0}
                      ariaLabel="Top right corner radius"
                      onCommit={(v) =>
                        updateShapesFigumaMeta(
                          editor,
                          styleTargets,
                          { cornerRadiusTopRight: Math.max(0, v) },
                          'corner-radius-tr'
                        )
                      }
                    />
                    <NumericField
                      prefix={
                        <svg width="11" height="11" viewBox="0 0 12 12" fill="none">
                          <path d="M2.5 2.5V6.5C2.5 8.15685 3.84315 9.5 5.5 9.5H9.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
                        </svg>
                      }
                      value={bl}
                      min={0}
                      decimals={0}
                      ariaLabel="Bottom left corner radius"
                      onCommit={(v) =>
                        updateShapesFigumaMeta(
                          editor,
                          styleTargets,
                          { cornerRadiusBottomLeft: Math.max(0, v) },
                          'corner-radius-bl'
                        )
                      }
                    />
                    <NumericField
                      prefix={
                        <svg width="11" height="11" viewBox="0 0 12 12" fill="none">
                          <path d="M2.5 9.5H6.5C8.15685 9.5 9.5 8.15685 9.5 6.5V2.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
                        </svg>
                      }
                      value={br}
                      min={0}
                      decimals={0}
                      ariaLabel="Bottom right corner radius"
                      onCommit={(v) =>
                        updateShapesFigumaMeta(
                          editor,
                          styleTargets,
                          { cornerRadiusBottomRight: Math.max(0, v) },
                          'corner-radius-br'
                        )
                      }
                    />
                  </div>
                ) : null}
              </>
            )
          })()}

        </section>

        {hasTextSelection ? (
          <section className="figuma-section">
            <div className="figuma-section-title">Typography</div>

            <select
              className="figuma-typo-select"
              value={style.fontFamily}
              aria-label="Font family"
              onChange={(e) => {
                const fontFamily = e.target.value
                const tldrawFont = fontFamily.includes('mono')
                  ? 'mono'
                  : fontFamily.includes('serif')
                    ? 'serif'
                    : 'sans'
                editor.markHistoryStoppingPoint('font-family')
                editor.updateShapes(
                  textTargets.map((s) => ({
                    id: s.id,
                    type: 'text',
                    props: { font: tldrawFont },
                    meta: {
                      ...s.meta,
                      figuma: { ...getResolvedFigumaStyle(s), fontFamily } as unknown as JsonObject,
                    },
                  })) as unknown as TLShapePartial[]
                )
              }}
            >
              <option value="Inter, sans-serif">Inter</option>
              <option value="'Mona Sans', Inter, sans-serif">Mona Sans</option>
              <option value="Roboto, sans-serif">Roboto</option>
              <option value="Poppins, sans-serif">Poppins</option>
              <option value="Montserrat, sans-serif">Montserrat</option>
              <option value="'Open Sans', sans-serif">Open Sans</option>
              <option value="Lato, sans-serif">Lato</option>
              <option value="'DM Sans', sans-serif">DM Sans</option>
              <option value="'Plus Jakarta Sans', sans-serif">Plus Jakarta Sans</option>
              <option value="'Space Grotesk', sans-serif">Space Grotesk</option>
              <option value="Arial, sans-serif">Arial</option>
              <option value="'Playfair Display', Georgia, serif">Playfair Display</option>
              <option value="Merriweather, Georgia, serif">Merriweather</option>
              <option value="Lora, Georgia, serif">Lora</option>
              <option value="Georgia, serif">Georgia</option>
              <option value="'JetBrains Mono', monospace">JetBrains Mono</option>
              <option value="'Fira Code', monospace">Fira Code</option>
            </select>

            <div className="figuma-two-col" style={{ marginTop: 6 }}>
              <select
                className="figuma-typo-select"
                value={style.fontWeight}
                aria-label="Font weight"
                onChange={(e) =>
                  updateShapesFigumaMeta(
                    editor,
                    textTargets,
                    { fontWeight: Number(e.target.value) },
                    'font-weight'
                  )
                }
              >
                <option value={300}>Light</option>
                <option value={400}>Regular</option>
                <option value={500}>Medium</option>
                <option value={600}>SemiBold</option>
                <option value={700}>Bold</option>
                <option value={800}>ExtraBold</option>
              </select>

              <NumericField
                prefix="Sz"
                value={style.fontSize}
                min={6}
                max={400}
                decimals={0}
                ariaLabel="Font size"
                onCommit={(nextSize) => {
                  const clamped = Math.max(6, Math.min(400, nextSize))
                  editor.markHistoryStoppingPoint('font-size')
                  editor.updateShapes(
                    textTargets.map((s) => ({
                      id: s.id,
                      type: 'text',
                      props: { size: 'm', scale: clamped / 24 },
                      meta: {
                        ...s.meta,
                        figuma: {
                          ...getResolvedFigumaStyle(s),
                          fontSize: clamped,
                        } as unknown as JsonObject,
                      },
                    })) as unknown as TLShapePartial[]
                  )
                }}
              />
            </div>

            <div className="figuma-two-col" style={{ marginTop: 6 }}>
              <div>
                <div className="figuma-sublabel">Line height</div>
                <NumericField
                  prefix="LH"
                  value={style.lineHeight}
                  suffix="%"
                  min={60}
                  max={400}
                  decimals={0}
                  ariaLabel="Line height"
                  onCommit={(v) =>
                    updateShapesFigumaMeta(
                      editor,
                      textTargets,
                      { lineHeight: Math.max(60, Math.min(400, v)) },
                      'line-height'
                    )
                  }
                />
              </div>
              <div>
                <div className="figuma-sublabel">Letter spacing</div>
                <NumericField
                  prefix="LS"
                  value={style.letterSpacing}
                  suffix="%"
                  min={-50}
                  max={200}
                  decimals={0}
                  ariaLabel="Letter spacing"
                  onCommit={(v) =>
                    updateShapesFigumaMeta(
                      editor,
                      textTargets,
                      { letterSpacing: Math.max(-50, Math.min(200, v)) },
                      'letter-spacing'
                    )
                  }
                />
              </div>
            </div>

            <div className="figuma-sublabel" style={{ marginTop: 8 }}>
              Alignment
            </div>
            <div className="figuma-typo-align-controls">
              <div className="figuma-typo-align-group" role="group" aria-label="Horizontal alignment">
                {(
                  [
                    { id: 'start', label: 'Align left', Icon: TextAlignLeftIcon },
                    { id: 'middle', label: 'Align center', Icon: TextAlignCenterIcon },
                    { id: 'end', label: 'Align right', Icon: TextAlignRightIcon },
                  ] as const
                ).map(({ id, label, Icon }) => (
                  <button
                    key={id}
                    type="button"
                    className={`figuma-typo-align-btn ${currentTextAlign === id ? 'is-active' : ''}`}
                    title={label}
                    aria-label={label}
                    aria-pressed={currentTextAlign === id}
                    onClick={() => {
                      editor.markHistoryStoppingPoint('text-align')
                      editor.updateShapes(
                        textTargets.map((s) => ({
                          id: s.id,
                          type: 'text',
                          props: { textAlign: id },
                        })) as unknown as TLShapePartial[]
                      )
                    }}
                  >
                    <Icon />
                  </button>
                ))}
              </div>

              <div className="figuma-typo-align-group" role="group" aria-label="Vertical alignment">
                {(
                  [
                    { id: 'top', label: 'Align top', Icon: TextAlignTopIcon },
                    { id: 'middle', label: 'Align middle', Icon: TextAlignMiddleIcon },
                    { id: 'bottom', label: 'Align bottom', Icon: TextAlignBottomIcon },
                  ] as const
                ).map(({ id, label, Icon }) => (
                  <button
                    key={id}
                    type="button"
                    className={`figuma-typo-align-btn ${style.textVerticalAlign === id ? 'is-active' : ''}`}
                    title={label}
                    aria-label={label}
                    aria-pressed={style.textVerticalAlign === id}
                    onClick={() =>
                      updateShapesFigumaMeta(
                        editor,
                        textTargets,
                        { textVerticalAlign: id },
                        'text-vertical-align'
                      )
                    }
                  >
                    <Icon />
                  </button>
                ))}
              </div>
            </div>

            <div className="figuma-sublabel" style={{ marginTop: 8 }}>
              Case
            </div>
            <div className="figuma-typo-case-row">
              {(
                [
                  { id: 'uppercase', label: 'AA', title: 'ALL UPPERCASE' },
                  { id: 'lowercase', label: 'aa', title: 'all lowercase' },
                  { id: 'title', label: 'Aa', title: 'Title Case' },
                  { id: 'camel', label: 'aA', title: 'camelCase' },
                ] as { id: FigumaTextCase; label: string; title: string }[]
              ).map(({ id, label, title }) => (
                <button
                  key={id}
                  type="button"
                  className={`figuma-typo-align-btn ${style.textCase === id ? 'is-active' : ''}`}
                  title={title}
                  aria-label={title}
                  aria-pressed={style.textCase === id}
                  onClick={() => {
                    editor.markHistoryStoppingPoint(`text-case-${id}`)
                    editor.updateShapes(
                      textTargets.map((s) => {
                        const richText = (s.props as { richText?: unknown }).richText
                        return {
                          id: s.id,
                          type: 'text',
                          props: { richText: transformRichTextCase(richText, id) },
                          meta: {
                            ...s.meta,
                            figuma: {
                              ...getResolvedFigumaStyle(s),
                              textCase: id,
                            } as unknown as JsonObject,
                          },
                        }
                      }) as unknown as TLShapePartial[]
                    )
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          </section>
        ) : null}

        <section className="figuma-section">
          <div className="figuma-section-header-row">
            <span className="figuma-section-title">Fill</span>
            <button
              type="button"
              className="figuma-icon-btn"
              title="Add fill"
              aria-label="Add fill"
              onClick={() => {
                const newLayer: FigumaFillLayer = {
                  id: `fill-${Date.now().toString(36)}`,
                  type: 'solid',
                  color: style.fills.length === 0 ? '#FFFFFF' : '#D9D9D9',
                  opacity: style.fills.length === 0 ? 100 : 50,
                  visible: true,
                  gradient: DEFAULT_GRADIENT,
                  imageAdjust: DEFAULT_IMAGE_ADJUST,
                }
                const nextFills = [newLayer, ...style.fills]
                updateShapesFigumaMeta(
                  editor,
                  styleTargets,
                  { fills: nextFills, fillVisible: true },
                  'fill-add'
                )
                setActiveFillIndex(0)
              }}
            >
              <PlusIcon />
            </button>
          </div>

          {style.fills.length > 0 ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {style.fills.map((layer, idx) => {
                const updateLayer = (patch: Partial<FigumaFillLayer>, mark?: string) => {
                  const nextFills = style.fills.map((item, i) =>
                    i === idx ? { ...item, ...patch } : item
                  )
                  updateShapesFigumaMeta(
                    editor,
                    styleTargets,
                    { fills: nextFills, fillVisible: nextFills.some((f) => f.visible) },
                    mark
                  )
                }

                return (
                  <div
                    key={layer.id || idx}
                    className="figuma-paint-row"
                    style={{ opacity: layer.visible ? 1 : 0.5 }}
                  >
                    <div className="figuma-paint-pill">
                      <button
                        type="button"
                        className="figuma-swatch-btn"
                        style={
                          layer.type === 'image' && layer.imageSrc
                            ? {
                              backgroundImage: `url(${layer.imageSrc})`,
                              backgroundSize: 'cover',
                              backgroundPosition: 'center',
                              opacity: layer.opacity / 100,
                            }
                            : layer.type === 'gradient'
                              ? {
                                background: buildCssGradient(layer.gradient ?? DEFAULT_GRADIENT),
                                opacity: layer.opacity / 100,
                              }
                              : {
                                backgroundColor: layer.color,
                                opacity: layer.opacity / 100,
                              }
                        }
                        title="Pick fill color, gradient, or image"
                        aria-label="Pick fill color, gradient, or image"
                        onClick={() => {
                          if (activePicker === 'fill' && activeFillIndex === idx) {
                            setActivePicker(null)
                          } else {
                            setActiveFillIndex(idx)
                            setActivePicker('fill')
                          }
                        }}
                      />
                      {layer.type === 'image' || layer.type === 'gradient' ? (
                        <button
                          type="button"
                          className="figuma-hex-input"
                          style={{ textAlign: 'left', cursor: 'pointer', textTransform: 'none' }}
                          onClick={() => {
                            if (activePicker === 'fill' && activeFillIndex === idx) {
                              setActivePicker(null)
                            } else {
                              setActiveFillIndex(idx)
                              setActivePicker('fill')
                            }
                          }}
                        >
                          {layer.type === 'image'
                            ? 'Image'
                            : (layer.gradient ?? DEFAULT_GRADIENT).type === 'radial'
                              ? 'Radial'
                              : 'Linear'}
                        </button>
                      ) : (
                        <HexInput
                          className="figuma-hex-input"
                          value={layer.color}
                          ariaLabel="Fill hex color"
                          onCommit={(norm) => updateLayer({ color: norm })}
                        />
                      )}
                      <span className="figuma-paint-divider" />
                      <span className="figuma-paint-pct-wrap">
                        <PercentInput
                          className="figuma-paint-pct-input"
                          value={layer.opacity}
                          ariaLabel="Fill opacity percentage"
                          onCommit={(val) => updateLayer({ opacity: val })}
                        />
                        <span className="figuma-paint-pct">%</span>
                      </span>
                    </div>
                    <button
                      type="button"
                      className="figuma-icon-btn"
                      title={layer.visible ? 'Hide fill' : 'Show fill'}
                      aria-label={layer.visible ? 'Hide fill' : 'Show fill'}
                      onClick={() => updateLayer({ visible: !layer.visible }, 'fill-toggle')}
                    >
                      {layer.visible ? <EyeOpenIcon /> : <EyeClosedIcon />}
                    </button>
                    <button
                      type="button"
                      className="figuma-icon-btn"
                      title="Remove fill"
                      aria-label="Remove fill"
                      onClick={() => {
                        setActivePicker(null)
                        const nextFills = style.fills.filter((_, i) => i !== idx)
                        updateShapesFigumaMeta(
                          editor,
                          styleTargets,
                          {
                            fills: nextFills,
                            fillVisible: nextFills.some((f) => f.visible),
                          },
                          'fill-remove'
                        )
                      }}
                    >
                      <MinusIcon />
                    </button>
                  </div>
                )
              })}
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
                  styleTargets,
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
                    style={
                      style.strokeType === 'gradient'
                        ? {
                          background: buildCssGradient(style.strokeGradient),
                          opacity: style.strokeOpacity / 100,
                        }
                        : {
                          backgroundColor: style.strokeColor,
                          opacity: style.strokeOpacity / 100,
                        }
                    }
                    title="Pick stroke color or gradient"
                    aria-label="Pick stroke color or gradient"
                    onClick={() =>
                      setActivePicker((prev) => (prev === 'stroke' ? null : 'stroke'))
                    }
                  />
                  {style.strokeType === 'gradient' ? (
                    <button
                      type="button"
                      className="figuma-hex-input"
                      style={{ textAlign: 'left', cursor: 'pointer', textTransform: 'none' }}
                      onClick={() =>
                        setActivePicker((prev) => (prev === 'stroke' ? null : 'stroke'))
                      }
                    >
                      {style.strokeGradient.type === 'radial' ? 'Radial' : 'Linear'}
                    </button>
                  ) : (
                    <HexInput
                      className="figuma-hex-input"
                      value={style.strokeColor}
                      ariaLabel="Stroke hex color"
                      onCommit={(norm) =>
                        updateShapesFigumaMeta(editor, styleTargets, {
                          strokeType: 'solid',
                          strokeColor: norm,
                        })
                      }
                    />
                  )}
                  <span className="figuma-paint-divider" />
                  <span className="figuma-paint-pct-wrap">
                    <PercentInput
                      className="figuma-paint-pct-input"
                      value={style.strokeOpacity}
                      ariaLabel="Stroke opacity percentage"
                      onCommit={(val) =>
                        updateShapesFigumaMeta(editor, styleTargets, {
                          strokeOpacity: val,
                        })
                      }
                    />
                    <span className="figuma-paint-pct">%</span>
                  </span>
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
                      styleTargets,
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
                        styleTargets,
                        { strokeWidth: Math.max(0, v) },
                        'stroke-width'
                      )
                    }
                  />
                </div>
                <input
                  type="range"
                  min={0}
                  max={32}
                  step={0.5}
                  value={Math.min(32, style.strokeWidth)}
                  aria-label="Stroke weight slider"
                  className="figuma-range-slider"
                  style={{
                    background: `linear-gradient(to right, #0d99ff ${(Math.min(32, style.strokeWidth) / 32) * 100}%, #e5e5e5 ${(Math.min(32, style.strokeWidth) / 32) * 100}%)`,
                  }}
                  onChange={(e) =>
                    updateShapesFigumaMeta(
                      editor,
                      styleTargets,
                      { strokeWidth: Number(e.target.value) },
                      'stroke-width'
                    )
                  }
                />
              </div>

              <div className="figuma-stroke-split-row">
                <div className="figuma-stroke-col">
                  <div className="figuma-sublabel" style={{ marginTop: 0 }}>Position</div>
                  <div className="figuma-segmented" role="radiogroup" aria-label="Stroke position">
                    {(
                      [
                        {
                          id: 'inside',
                          title: 'Inside',
                          svg: (
                            <svg width="13" height="13" viewBox="0 0 14 14" fill="none">
                              <path d="M2.5 2.5V8.5C2.5 10.1569 3.84315 11.5 5.5 11.5H11.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
                              <path d="M5.5 2.5V6.5C5.5 7.60457 6.39543 8.5 7.5 8.5H11.5" stroke="currentColor" strokeWidth="1.1" strokeDasharray="1.5 1.5" opacity="0.6" />
                            </svg>
                          ),
                        },
                        {
                          id: 'center',
                          title: 'Center',
                          svg: (
                            <svg width="13" height="13" viewBox="0 0 14 14" fill="none">
                              <path d="M2.5 2.5V8.5C2.5 10.1569 3.84315 11.5 5.5 11.5H11.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
                              <path d="M4.5 2.5V7.5C4.5 8.60457 5.39543 9.5 6.5 9.5H11.5" stroke="currentColor" strokeWidth="1.2" strokeDasharray="1.5 1.5" />
                            </svg>
                          ),
                        },
                        {
                          id: 'outside',
                          title: 'Outside',
                          svg: (
                            <svg width="13" height="13" viewBox="0 0 14 14" fill="none">
                              <path d="M2.5 2.5V8.5C2.5 10.1569 3.84315 11.5 5.5 11.5H11.5" stroke="currentColor" strokeWidth="1.1" strokeDasharray="1.5 1.5" opacity="0.6" />
                              <path d="M5.5 2.5V6.5C5.5 7.60457 6.39543 8.5 7.5 8.5H11.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
                            </svg>
                          ),
                        },
                      ] as { id: FigumaStrokePosition; title: string; svg: React.ReactNode }[]
                    ).map(({ id, title, svg }) => (
                      <button
                        key={id}
                        type="button"
                        role="radio"
                        title={title}
                        aria-label={`Stroke position ${title}`}
                        aria-checked={style.strokePosition === id}
                        className={`figuma-seg-btn ${style.strokePosition === id ? 'is-active' : ''}`}
                        onClick={() =>
                          updateShapesFigumaMeta(
                            editor,
                            styleTargets,
                            { strokePosition: id },
                            'stroke-position'
                          )
                        }
                      >
                        {svg}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="figuma-stroke-col">
                  <div className="figuma-sublabel" style={{ marginTop: 0 }}>Join</div>
                  <div className="figuma-stroke-inline-row">
                    <div className="figuma-segmented" role="radiogroup" aria-label="Stroke join">
                      {(
                        [
                          {
                            id: 'miter',
                            title: 'Miter',
                            svg: (
                              <svg width="13" height="13" viewBox="0 0 14 14" fill="none">
                                <path d="M3 11V3H11" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="miter" />
                                <path d="M6.5 11V6.5H11" stroke="currentColor" strokeWidth="1" strokeDasharray="1.5 1.5" opacity="0.55" />
                              </svg>
                            ),
                          },
                          {
                            id: 'bevel',
                            title: 'Bevel',
                            svg: (
                              <svg width="13" height="13" viewBox="0 0 14 14" fill="none">
                                <path d="M3 11V5.5L5.5 3H11" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="bevel" />
                                <path d="M6.5 11V6.5H11" stroke="currentColor" strokeWidth="1" strokeDasharray="1.5 1.5" opacity="0.55" />
                              </svg>
                            ),
                          },
                          {
                            id: 'round',
                            title: 'Round',
                            svg: (
                              <svg width="13" height="13" viewBox="0 0 14 14" fill="none">
                                <path d="M3 11V6C3 4.34315 4.34315 3 6 3H11" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
                                <path d="M6.5 11V6.5H11" stroke="currentColor" strokeWidth="1" strokeDasharray="1.5 1.5" opacity="0.55" />
                              </svg>
                            ),
                          },
                        ] as { id: FigumaStrokeJoin; title: string; svg: React.ReactNode }[]
                      ).map(({ id, title, svg }) => (
                        <button
                          key={id}
                          type="button"
                          role="radio"
                          title={title}
                          aria-label={`Stroke join ${title}`}
                          aria-checked={style.strokeJoin === id}
                          className={`figuma-seg-btn ${style.strokeJoin === id ? 'is-active' : ''}`}
                          onClick={() =>
                            updateShapesFigumaMeta(
                              editor,
                              styleTargets,
                              { strokeJoin: id },
                              'stroke-join'
                            )
                          }
                        >
                          {svg}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      className={`figuma-icon-btn ${showStrokeAdvanced ? 'is-active' : ''}`}
                      title="Advanced stroke settings"
                      aria-label="Advanced stroke settings"
                      onClick={() => setShowStrokeAdvanced((prev) => !prev)}
                    >
                      <svg width="13" height="13" viewBox="0 0 14 14" fill="none">
                        <path d="M4.5 2V12M9.5 2V12" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
                        <circle cx="4.5" cy="5" r="1.5" fill="#ffffff" stroke="currentColor" strokeWidth="1.2" />
                        <circle cx="9.5" cy="9" r="1.5" fill="#ffffff" stroke="currentColor" strokeWidth="1.2" />
                      </svg>
                    </button>
                  </div>
                </div>
              </div>

              <div className="figuma-sublabel">End points</div>
              <div className="figuma-segmented" role="radiogroup" aria-label="Stroke end points">
                {(
                  [
                    {
                      id: 'butt',
                      label: 'None',
                      svg: (
                        <svg width="14" height="12" viewBox="0 0 16 12" fill="none">
                          <path d="M3 2.5H13V9.5H3" stroke="currentColor" strokeWidth="1.3" />
                          <path d="M3 6H12" stroke="currentColor" strokeWidth="1" strokeDasharray="1.5 1.5" opacity="0.6" />
                        </svg>
                      ),
                    },
                    {
                      id: 'square',
                      label: 'Square',
                      svg: (
                        <svg width="14" height="12" viewBox="0 0 16 12" fill="none">
                          <path d="M13 2.5H4V9.5H13" stroke="currentColor" strokeWidth="1.3" />
                          <path d="M5 6H13" stroke="currentColor" strokeWidth="1" strokeDasharray="1.5 1.5" opacity="0.6" />
                        </svg>
                      ),
                    },
                    {
                      id: 'round',
                      label: 'Round',
                      svg: (
                        <svg width="14" height="12" viewBox="0 0 16 12" fill="none">
                          <path d="M13 2.5H6.5C4.567 2.5 3 4.067 3 6C3 7.933 4.567 9.5 6.5 9.5H13" stroke="currentColor" strokeWidth="1.3" />
                          <path d="M6.5 6H13" stroke="currentColor" strokeWidth="1" strokeDasharray="1.5 1.5" opacity="0.6" />
                        </svg>
                      ),
                    },
                  ] as { id: FigumaStrokeCap; label: string; svg: React.ReactNode }[]
                ).map(({ id, label, svg }) => (
                  <button
                    key={id}
                    type="button"
                    role="radio"
                    title={label}
                    aria-label={`End point ${label}`}
                    aria-checked={style.strokeCap === id}
                    className={`figuma-seg-btn ${style.strokeCap === id ? 'is-active' : ''}`}
                    onClick={() =>
                      updateShapesFigumaMeta(
                        editor,
                        styleTargets,
                        { strokeCap: id },
                        'stroke-cap'
                      )
                    }
                  >
                    {svg}
                    <span>{label}</span>
                  </button>
                ))}
              </div>

              {showStrokeAdvanced ? (
                <>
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
                            styleTargets,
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

                  {style.strokeStyle !== 'solid' ? (
                    <div className="figuma-corners-grid">
                      <NumericField
                        prefix={<span className="figuma-field-tag">Dash</span>}
                        value={style.strokeDashLength}
                        min={1}
                        decimals={0}
                        ariaLabel="Dash length"
                        onCommit={(v) =>
                          updateShapesFigumaMeta(
                            editor,
                            styleTargets,
                            { strokeDashLength: Math.max(1, v) },
                            'stroke-dash-len'
                          )
                        }
                      />
                      <NumericField
                        prefix={<span className="figuma-field-tag">Gap</span>}
                        value={style.strokeDashGap}
                        min={1}
                        decimals={0}
                        ariaLabel="Dash gap"
                        onCommit={(v) =>
                          updateShapesFigumaMeta(
                            editor,
                            styleTargets,
                            { strokeDashGap: Math.max(1, v) },
                            'stroke-dash-gap'
                          )
                        }
                      />
                    </div>
                  ) : null}
                </>
              ) : null}
            </>
          ) : (
            <p className="figuma-muted-hint">No stroke — click + to add</p>
          )}
        </section>

        {primary.type === 'image' ? (
          <section className="figuma-section">
            <div className="figuma-section-head">
              <span className="figuma-section-title">Image Scroll</span>
              <button
                type="button"
                className="figuma-icon-btn"
                style={{
                  width: 'auto',
                  padding: '0 8px',
                  fontSize: 11,
                  fontWeight: 600,
                  color: style.fillImageFit === 'scroll' ? '#0d99ff' : '#4b5563',
                }}
                onClick={() =>
                  updateShapesFigumaMeta(editor, styleTargets, {
                    fillImageFit: style.fillImageFit === 'scroll' ? 'cover' : 'scroll',
                  })
                }
                title="Toggle scrollable image container"
              >
                {style.fillImageFit === 'scroll' ? 'Scroll On' : 'Enable Scroll'}
              </button>
            </div>
            {style.fillImageFit === 'scroll' ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 11 }}>
                  <span style={{ width: 52, color: '#6b7280' }}>Scroll X</span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    value={style.fillImageOffsetX}
                    style={{ flex: 1 }}
                    onChange={(e) =>
                      updateShapesFigumaMeta(editor, styleTargets, {
                        fillImageOffsetX: Number(e.target.value),
                      })
                    }
                  />
                  <span style={{ width: 32, textAlign: 'right' }}>{style.fillImageOffsetX}%</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 11 }}>
                  <span style={{ width: 52, color: '#6b7280' }}>Scroll Y</span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    value={style.fillImageOffsetY}
                    style={{ flex: 1 }}
                    onChange={(e) =>
                      updateShapesFigumaMeta(editor, styleTargets, {
                        fillImageOffsetY: Number(e.target.value),
                      })
                    }
                  />
                  <span style={{ width: 32, textAlign: 'right' }}>{style.fillImageOffsetY}%</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 11 }}>
                  <span style={{ width: 52, color: '#6b7280' }}>Zoom</span>
                  <input
                    type="range"
                    min={50}
                    max={300}
                    step={5}
                    value={style.fillImageScale}
                    style={{ flex: 1 }}
                    onChange={(e) =>
                      updateShapesFigumaMeta(editor, styleTargets, {
                        fillImageScale: Number(e.target.value),
                      })
                    }
                  />
                  <span style={{ width: 32, textAlign: 'right' }}>{style.fillImageScale}%</span>
                </div>
              </div>
            ) : (
              <p className="figuma-muted-hint">Enable Scroll to pan inside large images</p>
            )}
          </section>
        ) : null}

        <ExportSection editor={editor} selectedShapes={selectedShapes} />
      </div>

      {activePicker === 'fill' && style.fills[activeFillIndex] ? (
        (() => {
          const activeLayer = style.fills[activeFillIndex]
          const updateActiveLayer = (patch: Partial<FigumaFillLayer>) => {
            const nextFills = style.fills.map((item, i) =>
              i === activeFillIndex ? { ...item, ...patch } : item
            )
            updateShapesFigumaMeta(editor, styleTargets, {
              fills: nextFills,
              fillVisible: true,
            })
          }
          return (
            <ColorPickerPopover
              key={`fill-${activeLayer.id || activeFillIndex}`}
              title="Fill"
              color={activeLayer.color}
              opacity={activeLayer.opacity}
              supportsImageFill
              fillType={activeLayer.type}
              gradient={activeLayer.gradient ?? DEFAULT_GRADIENT}
              onGradientChange={(nextGradient, nextOpacity) =>
                updateActiveLayer({
                  type: 'gradient',
                  gradient: nextGradient,
                  ...(nextOpacity !== undefined ? { opacity: nextOpacity } : {}),
                  visible: true,
                })
              }
              imageSrc={activeLayer.imageSrc ?? ''}
              imageFit={activeLayer.imageFit ?? 'cover'}
              imageAdjust={activeLayer.imageAdjust ?? DEFAULT_IMAGE_ADJUST}
              imageOffsetX={activeLayer.imageOffsetX ?? 50}
              imageOffsetY={activeLayer.imageOffsetY ?? 50}
              imageScale={activeLayer.imageScale ?? 100}
              onChange={(c, op) =>
                updateActiveLayer({
                  type: 'solid',
                  color: c,
                  opacity: op,
                  visible: true,
                })
              }
              onImageChange={(patch) =>
                updateActiveLayer({
                  ...(patch.fillType ? { type: patch.fillType } : {}),
                  ...(patch.fillImageSrc !== undefined
                    ? { imageSrc: patch.fillImageSrc }
                    : {}),
                  ...(patch.fillImageFit ? { imageFit: patch.fillImageFit } : {}),
                  ...(patch.fillImageAdjust
                    ? { imageAdjust: patch.fillImageAdjust }
                    : {}),
                  ...(patch.fillImageOffsetX !== undefined
                    ? { imageOffsetX: patch.fillImageOffsetX }
                    : {}),
                  ...(patch.fillImageOffsetY !== undefined
                    ? { imageOffsetY: patch.fillImageOffsetY }
                    : {}),
                  ...(patch.fillImageScale !== undefined
                    ? { imageScale: patch.fillImageScale }
                    : {}),
                  ...(patch.fillOpacity !== undefined
                    ? { opacity: patch.fillOpacity }
                    : {}),
                  visible: true,
                })
              }
              onClose={() => setActivePicker(null)}
            />
          )
        })()
      ) : null}

      {activePicker === 'stroke' ? (
        <ColorPickerPopover
          key="stroke"
          title="Stroke"
          color={style.strokeColor}
          opacity={style.strokeOpacity}
          supportsGradient
          fillType={style.strokeType}
          gradient={style.strokeGradient}
          onGradientChange={(nextGradient, nextOpacity) =>
            updateShapesFigumaMeta(editor, styleTargets, {
              strokeType: 'gradient',
              strokeGradient: nextGradient,
              ...(nextOpacity !== undefined ? { strokeOpacity: nextOpacity } : {}),
              strokeVisible: true,
            })
          }
          onChange={(c, op) =>
            updateShapesFigumaMeta(editor, styleTargets, {
              strokeType: 'solid',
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
