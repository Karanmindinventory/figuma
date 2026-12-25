import { useEffect, useRef, useState } from 'react'
import { createShapeId, GeoShapeGeoStyle, track, useEditor } from 'tldraw'
import {
  CheckIcon,
  ChevronDownIcon,
  CommentIcon,
  EraserIcon,
  FrameIcon,
  ImageIcon,
  PencilIcon,
  PointerIcon,
  ShapeIcon,
  SparklesIcon,
  TextIcon,
  type PointerToolId,
} from '../svg/element'
import { insertImageFileOnEditor } from '../utils/imageClipboard'
import './BottomToolbar.css'

type ShapeOption =
  | {
    id: string
    label: string
    shortcut?: string
    kind: 'geo'
    geo:
    | 'rectangle'
    | 'ellipse'
    | 'triangle'
    | 'diamond'
    | 'star'
    | 'hexagon'
    | 'arrow-right'
  }
  | {
    id: string
    label: string
    shortcut?: string
    kind: 'tool'
    toolId: 'arrow' | 'line'
  }

const POINTER_OPTIONS: {
  id: PointerToolId
  label: string
  shortcut: string
}[] = [
    { id: 'select', label: 'Move', shortcut: 'V' },
    { id: 'hand', label: 'Hand tool', shortcut: 'H' },
  ]

const SHAPE_OPTIONS: ShapeOption[] = [
  { id: 'rectangle', label: 'Rectangle', shortcut: 'R', kind: 'geo', geo: 'rectangle' },
  { id: 'square', label: 'Square', kind: 'geo', geo: 'rectangle' },
  { id: 'circle', label: 'Ellipse / Circle', shortcut: 'O', kind: 'geo', geo: 'ellipse' },
  { id: 'arrow', label: 'Arrow', shortcut: 'A', kind: 'tool', toolId: 'arrow' },
  { id: 'line', label: 'Line', shortcut: 'L', kind: 'tool', toolId: 'line' },
  { id: 'triangle', label: 'Triangle', kind: 'geo', geo: 'triangle' },
  { id: 'diamond', label: 'Diamond', kind: 'geo', geo: 'diamond' },
  { id: 'star', label: 'Star', kind: 'geo', geo: 'star' },
  { id: 'hexagon', label: 'Polygon', kind: 'geo', geo: 'hexagon' },
  { id: 'arrow-right', label: 'Block Arrow', kind: 'geo', geo: 'arrow-right' },
]

const FRAME_PRESETS: {
  id: string
  label: string
  width: number
  height: number
}[] = [
    { id: 'mobile-se', label: 'iPhone SE (Mobile)', width: 320, height: 568 },
    { id: 'tablet-portrait', label: 'iPad (Tablet Portrait)', width: 768, height: 1024 },
    { id: 'tablet-landscape', label: 'Tablet Landscape / Laptop', width: 1024, height: 768 },
    { id: 'desktop-macbook', label: 'MacBook Pro (Desktop)', width: 1440, height: 900 },
    { id: 'desktop-fhd', label: 'Full HD Monitor', width: 1920, height: 1080 },
  ]

function ToolTooltip({ label, shortcut }: { label: string; shortcut?: string }) {
  return (
    <span className="figuma-tooltip" role="tooltip">
      <span>{label}</span>
      {shortcut ? <span className="figuma-tooltip-shortcut">{shortcut}</span> : null}
    </span>
  )
}

const TrackedBottomToolbar = track(function BottomToolbarInner() {
  const editor = useEditor()
  const currentToolId = editor.getCurrentToolId()

  const [lastPointer, setLastPointer] = useState<PointerToolId>('select')
  const [lastShapeId, setLastShapeId] = useState<string>('rectangle')
  const [openMenu, setOpenMenu] = useState<'pointer' | 'frame' | 'shape' | null>(null)
  const [draggingShape, setDraggingShape] = useState<{
    option: ShapeOption
    x: number
    y: number
  } | null>(null)

  const toolbarRef = useRef<HTMLDivElement>(null)
  const imageInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (currentToolId === 'select' || currentToolId === 'hand') {
      setLastPointer(currentToolId)
    }
  }, [currentToolId])

  useEffect(() => {
    if (!openMenu) return
    const handlePointerDown = (e: PointerEvent) => {
      if (toolbarRef.current && !toolbarRef.current.contains(e.target as Node)) {
        setOpenMenu(null)
      }
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenu(null)
    }
    window.addEventListener('pointerdown', handlePointerDown)
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown)
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [openMenu])

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const target = e.target as HTMLElement | null
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return
      }

      const key = e.key.toLowerCase()
      if (key === 'v') {
        selectPointer('select')
      } else if (key === 'h') {
        selectPointer('hand')
      } else if (key === 'r') {
        selectShape(SHAPE_OPTIONS[0])
      } else if (key === 'o') {
        selectShape(SHAPE_OPTIONS[2])
      } else if (key === 'a') {
        selectShape(SHAPE_OPTIONS[3])
      } else if (key === 'l') {
        selectShape(SHAPE_OPTIONS[4])
      } else if (key === 't') {
        editor.setCurrentTool('text')
        setOpenMenu(null)
      } else if (key === 'd' || key === 'p') {
        editor.setCurrentTool('draw')
        setOpenMenu(null)
      } else if (key === 'f') {
        editor.setCurrentTool('frame')
        setOpenMenu(null)
      } else if (key === 'e') {
        editor.setCurrentTool('eraser')
        setOpenMenu(null)
      } else if (key === 'c') {
        editor.setCurrentTool('comment')
        setOpenMenu(null)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  })

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files ? Array.from(e.target.files) : []
    e.target.value = ''
    if (files.length === 0) return

    const baseCenter = editor.getViewportPageBounds().center
    const createdIds = []
    for (let i = 0; i < files.length; i++) {
      const file = files[i]
      try {
        const shapeId = await insertImageFileOnEditor(editor, file, {
          point: {
            x: baseCenter.x + i * 24,
            y: baseCenter.y + i * 24,
          },
        })
        if (shapeId) createdIds.push(shapeId)
      } catch {
        // Ignore invalid/unreadable files and continue with remaining selections
      }
    }

    if (createdIds.length > 1) {
      editor.select(...createdIds)
    }
  }

  const selectPointer = (id: PointerToolId) => {
    setLastPointer(id)
    editor.setCurrentTool(id)
    setOpenMenu(null)
  }

  const selectShape = (option: ShapeOption) => {
    setLastShapeId(option.id)
    if (option.kind === 'geo') {
      editor.setStyleForNextShapes(GeoShapeGeoStyle, option.geo)
      editor.setCurrentTool('geo')
    } else {
      editor.setCurrentTool(option.toolId)
    }
    setOpenMenu(null)
  }

  const createPresetFrame = (preset: (typeof FRAME_PRESETS)[number]) => {
    const vp = editor.getViewportPageBounds()
    const id = createShapeId()
    editor.markHistoryStoppingPoint('create-frame-preset')
    editor.createShape({
      id,
      type: 'frame',
      x: Math.round(vp.center.x - preset.width / 2),
      y: Math.round(vp.center.y - preset.height / 2),
      props: {
        w: preset.width,
        h: preset.height,
        name: preset.label,
      },
    })
    editor.select(id)
    editor.setCurrentTool('select')
    if (preset.width > vp.width * 0.9 || preset.height > vp.height * 0.9) {
      editor.zoomToSelection({ animation: { duration: 220 } })
    }
    setOpenMenu(null)
  }

  const dropShapeAtScreenPoint = (option: ShapeOption, clientX: number, clientY: number) => {
    const pagePoint = editor.screenToPage({ x: clientX, y: clientY })
    const id = createShapeId()
    const shapeType = option.kind === 'geo' ? 'geo' : option.toolId

    const targetFrame = editor.getShapeAtPoint(pagePoint, {
      hitInside: true,
      hitFrameInside: true,
      filter: (shape) => {
        const util = editor.getShapeUtil(shape)
        return util.isFrameLike(shape) && util.canReceiveNewChildrenOfType(shape, shapeType)
      },
    })

    const dropPoint = targetFrame ? editor.getPointInShapeSpace(targetFrame, pagePoint) : pagePoint
    const parentId = targetFrame?.id

    if (option.kind === 'geo') {
      const w = option.id === 'rectangle' ? 160 : 110
      const h = 110
      editor.createShape({
        id,
        type: 'geo',
        parentId,
        x: dropPoint.x - w / 2,
        y: dropPoint.y - h / 2,
        props: {
          geo: option.geo,
          w,
          h,
        },
      })
    } else if (option.toolId === 'arrow') {
      editor.createShape({
        id,
        type: 'arrow',
        parentId,
        x: dropPoint.x - 70,
        y: dropPoint.y,
        props: {
          start: { x: 0, y: 0 },
          end: { x: 140, y: 0 },
        },
      })
    } else {
      editor.createShape({
        id,
        type: 'line',
        parentId,
        x: dropPoint.x - 70,
        y: dropPoint.y,
        props: {
          points: {
            a1: { id: 'a1', index: 'a1' as never, x: 0, y: 0 },
            a2: { id: 'a2', index: 'a2' as never, x: 140, y: 0 },
          },
        },
      })
    }

    editor.select(id)
    editor.setCurrentTool('select')
    setLastShapeId(option.id)
    setOpenMenu(null)
  }

  const handleShapeItemPointerDown = (
    e: React.PointerEvent<HTMLButtonElement>,
    option: ShapeOption
  ) => {
    if (e.button !== 0) return
    const startX = e.clientX
    const startY = e.clientY
    let hasDragged = false

    const onMove = (moveEvent: PointerEvent) => {
      const dist = Math.hypot(moveEvent.clientX - startX, moveEvent.clientY - startY)
      if (!hasDragged && dist > 6) {
        hasDragged = true
      }
      if (hasDragged) {
        setDraggingShape({ option, x: moveEvent.clientX, y: moveEvent.clientY })
      }
    }

    const onUp = (upEvent: PointerEvent) => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      setDraggingShape(null)

      if (hasDragged) {
        const droppedInsideToolbar = toolbarRef.current?.contains(
          document.elementFromPoint(upEvent.clientX, upEvent.clientY)
        )
        if (!droppedInsideToolbar) {
          dropShapeAtScreenPoint(option, upEvent.clientX, upEvent.clientY)
        }
      } else {
        selectShape(option)
      }
    }

    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }

  const activePointer: PointerToolId =
    currentToolId === 'select' || currentToolId === 'hand' ? currentToolId : lastPointer

  const isPointerGroupActive = currentToolId === 'select' || currentToolId === 'hand'

  const activeShapeOption =
    SHAPE_OPTIONS.find((s) => s.id === lastShapeId) ?? SHAPE_OPTIONS[0]

  const isShapeGroupActive =
    currentToolId === 'geo' || currentToolId === 'arrow' || currentToolId === 'line'

  return (
    <>
      <div
        ref={toolbarRef}
        className="figuma-bottom-bar-anchor"
        onPointerDown={(e) => e.stopPropagation()}
      >
        <div className="figuma-bottom-bar" role="toolbar" aria-label="Canvas tools">
          <div className="figuma-tool-group">
            <div className="figuma-btn-wrap">
              <button
                type="button"
                className={`figuma-tool-btn ${isPointerGroupActive ? 'is-active' : ''}`}
                onClick={() => selectPointer(activePointer)}
                aria-label={activePointer === 'select' ? 'Move' : 'Hand tool'}
                aria-pressed={isPointerGroupActive}
              >
                <PointerIcon id={activePointer} />
              </button>
              <ToolTooltip
                label={activePointer === 'select' ? 'Move' : 'Hand tool'}
                shortcut={activePointer === 'select' ? 'V' : 'H'}
              />
            </div>

            <button
              type="button"
              className={`figuma-chevron-btn ${openMenu === 'pointer' ? 'is-open' : ''}`}
              onClick={() => setOpenMenu((m) => (m === 'pointer' ? null : 'pointer'))}
              aria-label="Choose Move or Hand tool"
              aria-expanded={openMenu === 'pointer'}
            >
              <ChevronDownIcon />
            </button>

            {openMenu === 'pointer' && (
              <div className="figuma-popover" role="menu" aria-label="Pointer tools">
                {POINTER_OPTIONS.map((opt) => {
                  const isSelected = activePointer === opt.id && isPointerGroupActive
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="menuitemradio"
                      aria-checked={isSelected}
                      className={`figuma-menu-item ${isSelected ? 'is-selected' : ''}`}
                      onClick={() => selectPointer(opt.id)}
                    >
                      <span className="figuma-menu-check">
                        {isSelected ? <CheckIcon /> : null}
                      </span>
                      <span className="figuma-menu-icon">
                        <PointerIcon id={opt.id} />
                      </span>
                      <span className="figuma-menu-label">{opt.label}</span>
                      <span className="figuma-menu-shortcut">{opt.shortcut}</span>
                    </button>
                  )
                })}
              </div>
            )}
          </div>

          <div className="figuma-tool-group">
            <div className="figuma-btn-wrap">
              <button
                type="button"
                className={`figuma-tool-btn ${currentToolId === 'frame' ? 'is-active' : ''}`}
                onClick={() => {
                  editor.setCurrentTool('frame')
                  setOpenMenu(null)
                }}
                aria-label="Frame"
                aria-pressed={currentToolId === 'frame'}
              >
                <FrameIcon />
              </button>
              <ToolTooltip label="Frame" shortcut="F" />
            </div>

            <button
              type="button"
              className={`figuma-chevron-btn ${openMenu === 'frame' ? 'is-open' : ''}`}
              onClick={() => setOpenMenu((m) => (m === 'frame' ? null : 'frame'))}
              aria-label="Choose a frame preset"
              aria-expanded={openMenu === 'frame'}
            >
              <ChevronDownIcon />
            </button>

            {openMenu === 'frame' && (
              <div className="figuma-popover" role="menu" aria-label="Frame presets">
                <div className="figuma-popover-hint">Choose a viewport or draw custom</div>
                <button
                  type="button"
                  role="menuitem"
                  className={`figuma-menu-item ${currentToolId === 'frame' ? 'is-selected' : ''}`}
                  onClick={() => {
                    editor.setCurrentTool('frame')
                    setOpenMenu(null)
                  }}
                >
                  <span className="figuma-menu-check">
                    {currentToolId === 'frame' ? <CheckIcon /> : null}
                  </span>
                  <span className="figuma-menu-icon">
                    <FrameIcon />
                  </span>
                  <span className="figuma-menu-label">Custom Frame</span>
                  <span className="figuma-menu-shortcut">F</span>
                </button>
                {FRAME_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    role="menuitem"
                    className="figuma-menu-item"
                    onClick={() => createPresetFrame(preset)}
                  >
                    <span className="figuma-menu-check" />
                    <span className="figuma-menu-icon">
                      <FrameIcon />
                    </span>
                    <span className="figuma-menu-label">{preset.label}</span>
                    <span className="figuma-menu-shortcut">
                      {preset.width} × {preset.height}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="figuma-tool-group">
            <div className="figuma-btn-wrap">
              <button
                type="button"
                className={`figuma-tool-btn ${isShapeGroupActive ? 'is-active' : ''}`}
                onClick={() => selectShape(activeShapeOption)}
                aria-label={activeShapeOption.label}
                aria-pressed={isShapeGroupActive}
              >
                <ShapeIcon id={activeShapeOption.id} />
              </button>
              <ToolTooltip
                label={activeShapeOption.label}
                shortcut={activeShapeOption.shortcut}
              />
            </div>

            <button
              type="button"
              className={`figuma-chevron-btn ${openMenu === 'shape' ? 'is-open' : ''}`}
              onClick={() => setOpenMenu((m) => (m === 'shape' ? null : 'shape'))}
              aria-label="Choose a shape"
              aria-expanded={openMenu === 'shape'}
            >
              <ChevronDownIcon />
            </button>

            {openMenu === 'shape' && (
              <div className="figuma-popover" role="menu" aria-label="Shape tools">
                <div className="figuma-popover-hint">Click to draw or drag onto canvas</div>
                {SHAPE_OPTIONS.map((opt) => {
                  const isSelected = activeShapeOption.id === opt.id && isShapeGroupActive
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="menuitemradio"
                      aria-checked={isSelected}
                      className={`figuma-menu-item ${isSelected ? 'is-selected' : ''}`}
                      onPointerDown={(e) => handleShapeItemPointerDown(e, opt)}
                    >
                      <span className="figuma-menu-check">
                        {isSelected ? <CheckIcon /> : null}
                      </span>
                      <span className="figuma-menu-icon">
                        <ShapeIcon id={opt.id} />
                      </span>
                      <span className="figuma-menu-label">{opt.label}</span>
                      {opt.shortcut && (
                        <span className="figuma-menu-shortcut">{opt.shortcut}</span>
                      )}
                    </button>
                  )
                })}
                <div className="figuma-menu-divider" role="separator" />
                <button
                  type="button"
                  role="menuitem"
                  className="figuma-menu-item"
                  onClick={() => {
                    setOpenMenu(null)
                    imageInputRef.current?.click()
                  }}
                >
                  <span className="figuma-menu-check" />
                  <span className="figuma-menu-icon">
                    <ImageIcon />
                  </span>
                  <span className="figuma-menu-label">Upload Image / SVG</span>
                </button>
              </div>
            )}
          </div>

          <div className="figuma-btn-wrap">
            <button
              type="button"
              className={`figuma-tool-btn ${currentToolId === 'draw' ? 'is-active' : ''}`}
              onClick={() => {
                editor.setCurrentTool('draw')
                setOpenMenu(null)
              }}
              aria-label="Pencil"
              aria-pressed={currentToolId === 'draw'}
            >
              <PencilIcon />
            </button>
            <ToolTooltip label="Pencil" shortcut="D" />
          </div>

          <div className="figuma-btn-wrap">
            <button
              type="button"
              className={`figuma-tool-btn ${currentToolId === 'text' ? 'is-active' : ''}`}
              onClick={() => {
                editor.setCurrentTool('text')
                setOpenMenu(null)
              }}
              aria-label="Text"
              aria-pressed={currentToolId === 'text'}
            >
              <TextIcon />
            </button>
            <ToolTooltip label="Text" shortcut="T" />
          </div>

          <div className="figuma-btn-wrap">
            <button
              type="button"
              className={`figuma-tool-btn ${currentToolId === 'comment' ? 'is-active' : ''}`}
              onClick={() => {
                editor.setCurrentTool('comment')
                setOpenMenu(null)
              }}
              aria-label="Comment"
              aria-pressed={currentToolId === 'comment'}
            >
              <CommentIcon />
            </button>
            <ToolTooltip label="Comment" shortcut="C" />
          </div>

          <div className="figuma-divider" aria-hidden="true" />

          <div className="figuma-btn-wrap">
            <button
              type="button"
              className={`figuma-tool-btn ${currentToolId === 'eraser' ? 'is-active' : ''}`}
              onClick={() => {
                editor.setCurrentTool('eraser')
                setOpenMenu(null)
              }}
              aria-label="Eraser"
              aria-pressed={currentToolId === 'eraser'}
            >
              <EraserIcon />
            </button>
            <ToolTooltip label="Eraser" shortcut="E" />
          </div>

          <div className="figuma-divider" aria-hidden="true" />

          <div className="figuma-btn-wrap">
            <button
              type="button"
              className="figuma-tool-btn"
              onClick={() => {
                setOpenMenu(null)
                window.dispatchEvent(new CustomEvent('figuma:open-ai-chat'))
              }}
              aria-label="Open KarMa AI Chat"
            >
              <SparklesIcon />
            </button>
            <ToolTooltip label="KarMa AI" shortcut="Alt+K" />
          </div>
        </div>
      </div>

      <input
        ref={imageInputRef}
        type="file"
        accept="image/*,.svg"
        multiple
        style={{ display: 'none' }}
        onChange={handleImageUpload}
      />

      {draggingShape && (
        <div
          className="figuma-drag-ghost"
          style={{ left: draggingShape.x, top: draggingShape.y }}
        >
          <ShapeIcon id={draggingShape.option.id} />
          <span>{draggingShape.option.label}</span>
        </div>
      )}
    </>
  )
})

export function BottomToolbar() {
  return <TrackedBottomToolbar />
}
