import { useCallback, useEffect, useRef, useState } from 'react'
import {
  PageRecordType,
  createShapeId,
  getIndexAbove,
  getIndexBelow,
  getIndexBetween,
  isShapeId,
  track,
  useEditor,
  type Editor,
  type IndexKey,
  type TLPage,
  type TLPageId,
  type TLParentId,
  type TLShape,
  type TLShapeId,
} from 'tldraw'
import { FrameIcon, PencilIcon, ShapeIcon, TextIcon } from '../svg/element'
import './LayersPanel.css'

type DropPosition = 'before' | 'inside' | 'after'

function isContainerShape(shape: TLShape): boolean {
  return shape.type === 'frame' || shape.type === 'group'
}

function isShapeHidden(shape: TLShape): boolean {
  return Boolean((shape.meta as Record<string, unknown> | undefined)?.figumaHidden)
}

function isShapeOrAncestorHidden(editor: Editor, shape: TLShape): boolean {
  let current: TLShape | undefined = shape
  while (current) {
    if (isShapeHidden(current)) return true
    if (!isShapeId(current.parentId)) break
    current = editor.getShape(current.parentId)
  }
  return false
}

function getShapeDisplayName(shape: TLShape): string {
  if (shape.type === 'frame') {
    const name = (shape.props as { name?: string }).name?.trim()
    return name || 'Frame'
  }
  const customName = (shape.meta as Record<string, unknown> | undefined)?.figumaName
  if (typeof customName === 'string' && customName.trim()) {
    return customName.trim()
  }
  if (shape.type === 'group') return 'Group'
  if (shape.type === 'geo') {
    const geo = (shape.props as { geo?: string }).geo
    switch (geo) {
      case 'ellipse':
        return 'Ellipse'
      case 'triangle':
        return 'Triangle'
      case 'diamond':
        return 'Diamond'
      case 'star':
        return 'Star'
      case 'hexagon':
        return 'Polygon'
      case 'arrow-right':
        return 'Block Arrow'
      default:
        return 'Rectangle'
    }
  }
  if (shape.type === 'text') return 'Text'
  if (shape.type === 'draw') return 'Vector'
  if (shape.type === 'line') return 'Line'
  if (shape.type === 'arrow') return 'Arrow'
  if (shape.type === 'image') return 'Image'
  if (shape.type === 'video') return 'Video'
  if (shape.type === 'note') return 'Note'
  if (shape.type === 'embed') return 'Embed'
  if (shape.type === 'bookmark') return 'Bookmark'
  return shape.type.charAt(0).toUpperCase() + shape.type.slice(1)
}

function isDescendantOf(editor: Editor, candidateId: TLShapeId, ancestorId: TLShapeId): boolean {
  let current: TLParentId | undefined = editor.getShape(candidateId)?.parentId
  while (current && isShapeId(current)) {
    if (current === ancestorId) return true
    current = editor.getShape(current)?.parentId
  }
  return false
}

function GroupIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <rect
        x="2"
        y="2"
        width="7.5"
        height="7.5"
        rx="1.2"
        stroke="currentColor"
        strokeWidth="1.25"
        strokeDasharray="2 1.5"
      />
      <rect
        x="6.5"
        y="6.5"
        width="7.5"
        height="7.5"
        rx="1.2"
        stroke="currentColor"
        strokeWidth="1.25"
      />
    </svg>
  )
}

function LayerTypeIcon({ shape }: { shape: TLShape }) {
  if (shape.type === 'frame') return <FrameIcon />
  if (shape.type === 'group') return <GroupIcon />
  if (shape.type === 'text') return <TextIcon />
  if (shape.type === 'draw') return <PencilIcon />
  if (shape.type === 'line') return <ShapeIcon id="line" />
  if (shape.type === 'arrow') return <ShapeIcon id="arrow" />
  if (shape.type === 'geo') {
    const geo = (shape.props as { geo?: string }).geo
    const iconId =
      geo === 'ellipse'
        ? 'circle'
        : geo === 'triangle' ||
          geo === 'diamond' ||
          geo === 'star' ||
          geo === 'hexagon' ||
          geo === 'arrow-right'
          ? geo
          : 'rectangle'
    return <ShapeIcon id={iconId} />
  }
  return <ShapeIcon id="rectangle" />
}

function ChevronRightIcon() {
  return (
    <svg width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden="true">
      <path
        d="M3.5 2L6.5 5L3.5 8"
        stroke="currentColor"
        strokeWidth="1.35"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function CollapseAllIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M3 4.5H13M3 8H13M3 11.5H13"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinecap="round"
      />
      <path
        d="M11 2.5L13 4.5L11 6.5"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity="0"
      />
    </svg>
  )
}

function LockIcon({ locked }: { locked: boolean }) {
  if (locked) {
    return (
      <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <path
          d="M5 7V5a3 3 0 0 1 6 0v2"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
        <rect x="3" y="7" width="10" height="7" rx="1.8" fill="currentColor" />
        <circle cx="8" cy="10.5" r="1" fill="#ffffff" />
      </svg>
    )
  }
  return (
    <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M10.5 7V4.6a2.5 2.5 0 0 1 4.6-1.3"
        stroke="currentColor"
        strokeWidth="1.35"
        strokeLinecap="round"
      />
      <rect x="2.5" y="7" width="9.5" height="6.8" rx="1.5" stroke="currentColor" strokeWidth="1.35" />
    </svg>
  )
}

function EyeIcon({ hidden }: { hidden: boolean }) {
  if (hidden) {
    return (
      <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <path
          d="M2.5 6.5C3.9 8.7 5.8 9.8 8 9.8c2.2 0 4.1-1.1 5.5-3.3"
          stroke="currentColor"
          strokeWidth="1.35"
          strokeLinecap="round"
        />
        <path
          d="M4.5 9L3.5 11M8 9.8V12M11.5 9L12.5 11"
          stroke="currentColor"
          strokeWidth="1.35"
          strokeLinecap="round"
        />
      </svg>
    )
  }
  return (
    <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M1.8 8C3.2 5.3 5.4 4 8 4s4.8 1.3 6.2 4c-1.4 2.7-3.6 4-6.2 4S3.2 10.7 1.8 8Z"
        stroke="currentColor"
        strokeWidth="1.35"
      />
      <circle cx="8" cy="8" r="1.8" stroke="currentColor" strokeWidth="1.35" />
    </svg>
  )
}

function groupSelectedShapes(editor: Editor): void {
  if (editor.getIsReadonly()) return
  const selectedIds = editor.getSelectedShapeIds()
  if (selectedIds.length === 0) return

  if (selectedIds.length >= 2) {
    editor.markHistoryStoppingPoint('group')
    editor.groupShapes(selectedIds)
    return
  }

  const shape = editor.getShape(selectedIds[0])
  if (!shape || shape.isLocked) return
  const bounds = editor.getShapePageBounds(shape)
  if (!bounds) return

  const groupId = createShapeId()
  editor.markHistoryStoppingPoint('group')
  editor.run(() => {
    editor.createShapes([
      {
        id: groupId,
        type: 'group',
        parentId: shape.parentId,
        index: shape.index,
        x: bounds.x,
        y: bounds.y,
        opacity: 1,
        props: {},
      },
    ])
    editor.reparentShapes([shape.id], groupId)
    editor.select(groupId)
  })
}

function ungroupSelectedShapes(editor: Editor): void {
  if (editor.getIsReadonly()) return
  const selectedIds = editor.getSelectedShapeIds()
  if (selectedIds.length === 0) return
  const hasGroup = selectedIds.some((id) => editor.getShape(id)?.type === 'group')
  if (!hasGroup) return
  editor.markHistoryStoppingPoint('ungroup')
  editor.ungroupShapes(selectedIds)
}

const TrackedLayersPanel = track(function LayersPanelInner() {
  const editor = useEditor()
  const pages = editor.getPages()
  const pageId = editor.getCurrentPageId()
  const selectedIds = editor.getSelectedShapeIds()
  const selectedSet = new Set(selectedIds)

  const [pageSearchOpen, setPageSearchOpen] = useState(false)
  const [pageSearchQuery, setPageSearchQuery] = useState('')
  const [editingPageId, setEditingPageId] = useState<TLPageId | null>(null)
  const [pageRenameDraft, setPageRenameDraft] = useState('')
  const [pagePendingDelete, setPagePendingDelete] = useState<TLPage | null>(null)

  const [expandedIds, setExpandedIds] = useState<Set<TLShapeId>>(() => new Set())
  const [editingId, setEditingId] = useState<TLShapeId | null>(null)
  const [renameDraft, setRenameDraft] = useState('')
  const [draggedId, setDraggedId] = useState<TLShapeId | null>(null)
  const [dropTarget, setDropTarget] = useState<{
    id: TLShapeId
    position: DropPosition
  } | null>(null)

  const renameInputRef = useRef<HTMLInputElement>(null)
  const pageRenameInputRef = useRef<HTMLInputElement>(null)
  const pageSearchInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (editingPageId && pageRenameInputRef.current) {
      pageRenameInputRef.current.focus()
      pageRenameInputRef.current.select()
    }
  }, [editingPageId])

  useEffect(() => {
    if (pageSearchOpen && pageSearchInputRef.current) {
      pageSearchInputRef.current.focus()
    }
  }, [pageSearchOpen])

  const handleCreatePage = () => {
    const nextNum = pages.length + 1
    const newId = PageRecordType.createId()
    editor.markHistoryStoppingPoint('create-page')
    editor.createPage({ id: newId, name: `Page ${nextNum}` })
    editor.setCurrentPage(newId)
  }

  const startPageRename = (page: TLPage) => {
    setEditingPageId(page.id)
    setPageRenameDraft(page.name)
  }

  const commitPageRename = (page: TLPage) => {
    const trimmed = pageRenameDraft.trim()
    setEditingPageId(null)
    if (!trimmed || trimmed === page.name) return
    editor.markHistoryStoppingPoint('rename-page')
    editor.renamePage(page.id, trimmed)
  }

  const handleDeletePage = (page: TLPage) => {
    if (pages.length <= 1) return
    setPagePendingDelete(page)
  }

  const confirmDeletePage = () => {
    if (!pagePendingDelete || pages.length <= 1) {
      setPagePendingDelete(null)
      return
    }
    editor.markHistoryStoppingPoint('delete-page')
    editor.deletePage(pagePendingDelete.id)
    setPagePendingDelete(null)
  }

  const normalizedQuery = pageSearchQuery.trim().toLowerCase()
  const visiblePages = normalizedQuery
    ? pages.filter((p) => p.name.toLowerCase().includes(normalizedQuery))
    : pages

  useEffect(() => {
    if (selectedIds.length === 0) return
    const toExpand: TLShapeId[] = []
    for (const id of selectedIds) {
      let parentId = editor.getShape(id)?.parentId
      while (parentId && isShapeId(parentId)) {
        toExpand.push(parentId)
        parentId = editor.getShape(parentId)?.parentId
      }
    }
    if (toExpand.length === 0) return
    setExpandedIds((prev) => {
      let changed = false
      for (const id of toExpand) {
        if (!prev.has(id)) {
          changed = true
          break
        }
      }
      if (!changed) return prev
      const next = new Set(prev)
      for (const id of toExpand) next.add(id)
      return next
    })
  }, [editor, selectedIds])

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return
      }
      if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === 'g') {
        e.preventDefault()
        if (e.shiftKey) {
          ungroupSelectedShapes(editor)
        } else {
          groupSelectedShapes(editor)
        }
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [editor])

  const toggleExpand = useCallback((id: TLShapeId) => {
    setExpandedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) {
        next.delete(id)
      } else {
        next.add(id)
      }
      return next
    })
  }, [])

  const collapseAll = useCallback(() => {
    setExpandedIds(new Set())
  }, [])

  const startRename = useCallback((shape: TLShape) => {
    setEditingId(shape.id)
    setRenameDraft(getShapeDisplayName(shape))
    requestAnimationFrame(() => {
      renameInputRef.current?.select()
    })
  }, [])

  const commitRename = useCallback(
    (shape: TLShape) => {
      const trimmed = renameDraft.trim()
      setEditingId(null)
      if (!trimmed) return
      if (trimmed === getShapeDisplayName(shape)) return

      editor.markHistoryStoppingPoint('rename-layer')
      if (shape.type === 'frame') {
        editor.updateShape({
          id: shape.id,
          type: 'frame',
          props: { name: trimmed },
        })
      } else {
        editor.updateShape({
          id: shape.id,
          type: shape.type,
          meta: {
            ...shape.meta,
            figumaName: trimmed,
          },
        })
      }
    },
    [editor, renameDraft]
  )

  const toggleVisibility = useCallback(
    (shape: TLShape) => {
      const nextHidden = !isShapeHidden(shape)
      editor.markHistoryStoppingPoint('toggle-layer-visibility')
      editor.updateShape({
        id: shape.id,
        type: shape.type,
        meta: {
          ...shape.meta,
          figumaHidden: nextHidden,
        },
      })
      if (nextHidden) {
        const toDeselect = editor
          .getSelectedShapeIds()
          .filter((id) => id === shape.id || isDescendantOf(editor, id, shape.id))
        if (toDeselect.length > 0) {
          editor.deselect(...toDeselect)
        }
      }
    },
    [editor]
  )

  const toggleLock = useCallback(
    (shape: TLShape) => {
      editor.markHistoryStoppingPoint('toggle-layer-lock')
      editor.toggleLock([shape.id])
    },
    [editor]
  )

  const handleRowClick = useCallback(
    (e: React.MouseEvent, shape: TLShape) => {
      if (isShapeOrAncestorHidden(editor, shape)) return
      if (e.metaKey || e.ctrlKey || e.shiftKey) {
        const current = editor.getSelectedShapeIds()
        if (current.includes(shape.id)) {
          editor.setSelectedShapes(current.filter((id) => id !== shape.id))
        } else {
          editor.setSelectedShapes([...current, shape.id])
        }
      } else {
        editor.select(shape.id)
      }
    },
    [editor]
  )

  const handleDropOnRow = useCallback(
    (targetShape: TLShape, position: DropPosition) => {
      if (!draggedId || draggedId === targetShape.id) return
      const dragShape = editor.getShape(draggedId)
      if (!dragShape) return
      if (isDescendantOf(editor, targetShape.id, draggedId)) return

      editor.markHistoryStoppingPoint('reorder-layer')

      if (position === 'inside' && isContainerShape(targetShape)) {
        editor.reparentShapes([draggedId], targetShape.id)
        setExpandedIds((prev) => new Set(prev).add(targetShape.id))
        return
      }

      const targetParentId = targetShape.parentId
      const siblingsAsc = editor
        .getSortedChildIdsForParent(targetParentId)
        .filter((id) => id !== draggedId)
      const targetIdx = siblingsAsc.indexOf(targetShape.id)
      if (targetIdx === -1) return

      const lowerSibling =
        position === 'before'
          ? targetShape
          : siblingsAsc[targetIdx - 1]
            ? editor.getShape(siblingsAsc[targetIdx - 1])
            : undefined
      const upperSibling =
        position === 'after'
          ? targetShape
          : siblingsAsc[targetIdx + 1]
            ? editor.getShape(siblingsAsc[targetIdx + 1])
            : undefined

      let newIndex: IndexKey
      if (lowerSibling && upperSibling) {
        newIndex = getIndexBetween(lowerSibling.index, upperSibling.index)
      } else if (lowerSibling) {
        newIndex = getIndexAbove(lowerSibling.index)
      } else if (upperSibling) {
        newIndex = getIndexBelow(upperSibling.index)
      } else {
        newIndex = targetShape.index
      }

      editor.run(() => {
        if (dragShape.parentId !== targetParentId) {
          editor.reparentShapes([draggedId], targetParentId)
        }
        const updated = editor.getShape(draggedId)
        if (updated) {
          editor.updateShape({
            id: draggedId,
            type: updated.type,
            index: newIndex,
          })
        }
      })
    },
    [draggedId, editor]
  )

  const rootChildIds = [...editor.getSortedChildIdsForParent(pageId)].reverse()

  const renderLayerNode = (shapeId: TLShapeId, depth: number, ancestorHidden = false): React.ReactNode => {
    const shape = editor.getShape(shapeId)
    if (!shape) return null

    const childIds = [...editor.getSortedChildIdsForParent(shapeId)].reverse()
    const hasChildren = childIds.length > 0
    const isContainer = isContainerShape(shape)
    const isExpanded = expandedIds.has(shapeId)
    const isSelected = selectedSet.has(shapeId)
    const hidden = isShapeHidden(shape) || ancestorHidden
    const isEditing = editingId === shapeId
    const dropPos = dropTarget?.id === shapeId ? dropTarget.position : null

    const rowClasses = [
      'figuma-layer-row',
      isSelected ? 'is-selected' : '',
      hidden ? 'is-hidden-layer' : '',
      isContainer ? 'is-container' : '',
      dropPos === 'before' ? 'is-drop-before' : '',
      dropPos === 'after' ? 'is-drop-after' : '',
      dropPos === 'inside' ? 'is-drop-inside' : '',
    ]
      .filter(Boolean)
      .join(' ')

    return (
      <div key={shapeId}>
        <div
          className={rowClasses}
          style={{ paddingLeft: `${6 + depth * 14}px` }}
          draggable={!isEditing}
          onClick={(e) => handleRowClick(e, shape)}
          onDoubleClick={(e) => {
            e.stopPropagation()
            startRename(shape)
          }}
          onDragStart={(e) => {
            setDraggedId(shapeId)
            e.dataTransfer.effectAllowed = 'move'
            e.dataTransfer.setData('text/plain', shapeId)
          }}
          onDragEnd={() => {
            setDraggedId(null)
            setDropTarget(null)
          }}
          onDragOver={(e) => {
            if (!draggedId || draggedId === shapeId) return
            e.preventDefault()
            e.dataTransfer.dropEffect = 'move'
            const rect = e.currentTarget.getBoundingClientRect()
            const relY = (e.clientY - rect.top) / rect.height
            let position: DropPosition
            if (isContainer && relY > 0.25 && relY < 0.75) {
              position = 'inside'
            } else if (relY < 0.5) {
              position = 'before'
            } else {
              position = 'after'
            }
            setDropTarget({ id: shapeId, position })
          }}
          onDragLeave={() => {
            setDropTarget((prev) => (prev?.id === shapeId ? null : prev))
          }}
          onDrop={(e) => {
            e.preventDefault()
            const pos = dropTarget?.id === shapeId ? dropTarget.position : 'after'
            setDropTarget(null)
            handleDropOnRow(shape, pos)
            setDraggedId(null)
          }}
        >
          {hasChildren ? (
            <button
              type="button"
              className={`figuma-layer-expand-btn ${isExpanded ? 'is-expanded' : ''}`}
              aria-label={isExpanded ? 'Collapse layer' : 'Expand layer'}
              onClick={(e) => {
                e.stopPropagation()
                toggleExpand(shapeId)
              }}
            >
              <ChevronRightIcon />
            </button>
          ) : (
            <span className="figuma-layer-expand-spacer" />
          )}

          <span className="figuma-layer-type-icon">
            <LayerTypeIcon shape={shape} />
          </span>

          {isEditing ? (
            <input
              ref={renameInputRef}
              type="text"
              className="figuma-layer-rename-input"
              value={renameDraft}
              onClick={(e) => e.stopPropagation()}
              onChange={(e) => setRenameDraft(e.target.value)}
              onBlur={() => commitRename(shape)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  commitRename(shape)
                } else if (e.key === 'Escape') {
                  setEditingId(null)
                }
              }}
            />
          ) : (
            <span className="figuma-layer-name">{getShapeDisplayName(shape)}</span>
          )}

          <div className="figuma-layer-actions" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              className={`figuma-layer-action-btn ${shape.isLocked ? 'is-active' : ''}`}
              title={shape.isLocked ? 'Unlock layer' : 'Lock layer'}
              aria-label={shape.isLocked ? 'Unlock layer' : 'Lock layer'}
              onClick={() => toggleLock(shape)}
            >
              <LockIcon locked={shape.isLocked} />
            </button>
            <button
              type="button"
              className={`figuma-layer-action-btn ${hidden ? 'is-active' : ''}`}
              title={hidden ? 'Show layer' : 'Hide layer'}
              aria-label={hidden ? 'Show layer' : 'Hide layer'}
              onClick={() => toggleVisibility(shape)}
            >
              <EyeIcon hidden={hidden} />
            </button>
          </div>
        </div>

        {hasChildren && isExpanded ? childIds.map((cid) => renderLayerNode(cid, depth + 1, hidden)) : null}
      </div>
    )
  }

  return (
    <aside
      className="figuma-layers-panel"
      onPointerDown={(e) => e.stopPropagation()}
      aria-label="Pages and Layers"
    >
      <div className="figuma-brand-header">
        <img src="/favicon.svg" alt="KarMa" className="figuma-brand-logo" />
        <span className="figuma-brand-name">KarMa</span>
      </div>

      <div className="figuma-pages-section">
        <div className="figuma-pages-header">
          <span className="figuma-layers-title">Pages</span>
          <div className="figuma-layers-header-actions">
            <button
              type="button"
              className="figuma-layers-collapse-btn"
              title={pageSearchOpen ? 'Close page search' : 'Search pages'}
              aria-label="Search pages"
              onClick={() => {
                setPageSearchOpen((prev) => {
                  const next = !prev
                  if (!next) setPageSearchQuery('')
                  return next
                })
              }}
            >
              <svg width="14" height="14" viewBox="0 0 16 16" fill="none">
                <circle cx="7" cy="7" r="4.5" stroke="currentColor" strokeWidth="1.4" />
                <path d="M10.5 10.5L13.5 13.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
              </svg>
            </button>
            <button
              type="button"
              className="figuma-layers-collapse-btn"
              title="Add new page"
              aria-label="Add new page"
              onClick={handleCreatePage}
            >
              <svg width="14" height="14" viewBox="0 0 16 16" fill="none">
                <path d="M8 3.25V12.75M3.25 8H12.75" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
              </svg>
            </button>
          </div>
        </div>

        {pageSearchOpen ? (
          <div className="figuma-pages-search-wrap">
            <input
              ref={pageSearchInputRef}
              type="text"
              className="figuma-pages-search-input"
              placeholder="Filter pages..."
              value={pageSearchQuery}
              onChange={(e) => setPageSearchQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  setPageSearchOpen(false)
                  setPageSearchQuery('')
                }
              }}
            />
          </div>
        ) : null}

        <div className="figuma-pages-list" role="listbox" aria-label="Pages">
          {visiblePages.length === 0 ? (
            <div className="figuma-pages-empty">No matching pages</div>
          ) : (
            visiblePages.map((page) => {
              const isActive = page.id === pageId
              const isEditing = editingPageId === page.id
              return (
                <div
                  key={page.id}
                  role="option"
                  aria-selected={isActive}
                  className={`figuma-page-row ${isActive ? 'is-active' : ''}`}
                  onClick={() => {
                    if (!isEditing && !isActive) {
                      editor.setCurrentPage(page.id)
                    }
                  }}
                  onDoubleClick={() => startPageRename(page)}
                  title="Double-click to rename page"
                >
                  {isEditing ? (
                    <input
                      ref={pageRenameInputRef}
                      className="figuma-page-rename-input"
                      value={pageRenameDraft}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) => setPageRenameDraft(e.target.value)}
                      onBlur={() => commitPageRename(page)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          commitPageRename(page)
                        } else if (e.key === 'Escape') {
                          setEditingPageId(null)
                        }
                      }}
                    />
                  ) : (
                    <span className="figuma-page-name">{page.name}</span>
                  )}

                  {pages.length > 1 && !isEditing ? (
                    <button
                      type="button"
                      className="figuma-page-delete-btn"
                      title="Delete page"
                      aria-label={`Delete ${page.name}`}
                      onClick={(e) => {
                        e.stopPropagation()
                        handleDeletePage(page)
                      }}
                    >
                      <svg width="11" height="11" viewBox="0 0 12 12" fill="none">
                        <path
                          d="M3 3L9 9M9 3L3 9"
                          stroke="currentColor"
                          strokeWidth="1.4"
                          strokeLinecap="round"
                        />
                      </svg>
                    </button>
                  ) : null}
                </div>
              )
            })
          )}
        </div>
      </div>

      <div className="figuma-layers-header">
        <span className="figuma-layers-title">Layers</span>
        <div className="figuma-layers-header-actions">
          <button
            type="button"
            className="figuma-layers-collapse-btn"
            title="Collapse all layers"
            aria-label="Collapse all layers"
            disabled={expandedIds.size === 0}
            onClick={collapseAll}
          >
            <CollapseAllIcon />
          </button>
        </div>
      </div>

      <div className="figuma-layers-list" role="tree" aria-label="Layer hierarchy">
        {rootChildIds.length === 0 ? (
          <div className="figuma-layers-empty">
            No layers yet. Draw a frame or shape to get started.
          </div>
        ) : (
          rootChildIds.map((id) => renderLayerNode(id, 0))
        )}
      </div>

      <div className="figuma-layers-footer">
        <span>Group</span>
        <span>
          <kbd className="figuma-layers-kbd">Ctrl</kbd> +{' '}
          <kbd className="figuma-layers-kbd">G</kbd>
        </span>
      </div>

      {pagePendingDelete ? (
        <div
          className="figuma-modal-backdrop"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => setPagePendingDelete(null)}
        >
          <div
            className="figuma-modal-card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="figuma-delete-page-title"
            onClick={(e) => e.stopPropagation()}
          >
            <div id="figuma-delete-page-title" className="figuma-modal-title">
              Delete page?
            </div>
            <div className="figuma-modal-desc">
              Are you sure you want to delete <strong>{pagePendingDelete.name}</strong>? All layers on this page will be removed.
            </div>
            <div className="figuma-modal-actions">
              <button
                type="button"
                className="figuma-modal-btn"
                onClick={() => setPagePendingDelete(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="figuma-modal-btn figuma-modal-btn--danger"
                onClick={confirmDeletePage}
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </aside>
  )
})

export function LayersPanel() {
  return <TrackedLayersPanel />
}
