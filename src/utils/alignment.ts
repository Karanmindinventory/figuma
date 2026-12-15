import { type Box, type Editor, type TLShape, type TLShapeId, type TLShapePartial } from 'tldraw'

export type AlignOperation =
  | 'left'
  | 'center-horizontal'
  | 'right'
  | 'top'
  | 'center-vertical'
  | 'bottom'

export type DistributeOperation = 'horizontal' | 'vertical'

export function getParentFrame(editor: Editor, shape: TLShape): TLShape | null {
  const pageId = editor.getCurrentPageId()
  let parentId = shape.parentId
  while (parentId && parentId !== pageId) {
    const parent = editor.getShape(parentId as TLShapeId)
    if (!parent) return null
    if (editor.isShapeFrameLike(parent)) {
      return parent
    }
    parentId = parent.parentId
  }
  return null
}

export function canAlignSelection(editor: Editor): boolean {
  const selectedIds = editor.getSelectedShapeIds()
  if (selectedIds.length >= 2) return true
  if (selectedIds.length === 1) {
    const shape = editor.getShape(selectedIds[0])
    if (!shape) return false
    return getParentFrame(editor, shape) !== null
  }
  return false
}
export function canDistributeSelection(editor: Editor): boolean {
  return editor.getSelectedShapeIds().length >= 3
}
export function alignSelection(editor: Editor, operation: AlignOperation): void {
  if (editor.getIsReadonly()) return
  const selectedIds = editor.getSelectedShapeIds()
  if (selectedIds.length === 0) return

  if (selectedIds.length >= 2) {
    editor.markHistoryStoppingPoint(`align-${operation}`)
    editor.alignShapes(selectedIds, operation)
    return
  }
  const shape = editor.getShape(selectedIds[0])
  if (!shape) return
  const parentFrame = getParentFrame(editor, shape)
  if (!parentFrame) return

  const shapeBounds = editor.getShapePageBounds(shape)
  const frameBounds = editor.getShapePageBounds(parentFrame)
  if (!shapeBounds || !frameBounds) return

  const delta = { x: 0, y: 0 }
  switch (operation) {
    case 'left':
      delta.x = frameBounds.minX - shapeBounds.minX
      break
    case 'center-horizontal':
      delta.x = frameBounds.midX - shapeBounds.midX
      break
    case 'right':
      delta.x = frameBounds.maxX - shapeBounds.maxX
      break
    case 'top':
      delta.y = frameBounds.minY - shapeBounds.minY
      break
    case 'center-vertical':
      delta.y = frameBounds.midY - shapeBounds.midY
      break
    case 'bottom':
      delta.y = frameBounds.maxY - shapeBounds.maxY
      break
  }

  if (Math.abs(delta.x) < 1e-4 && Math.abs(delta.y) < 1e-4) return

  editor.markHistoryStoppingPoint(`align-${operation}`)
  editor.nudgeShapes([shape.id], delta)
}
export function distributeSelection(editor: Editor, operation: DistributeOperation): void {
  if (editor.getIsReadonly()) return
  const selectedIds = editor.getSelectedShapeIds()
  if (selectedIds.length < 3) return

  editor.markHistoryStoppingPoint(`distribute-${operation}`)
  editor.distributeShapes(selectedIds, operation)
}


interface GapItem {
  shape: TLShape
  bounds: Box
}

function groupIntoRows(items: GapItem[]): GapItem[][] {
  const sorted = [...items].sort((a, b) => a.bounds.minY - b.bounds.minY)
  const rows: GapItem[][] = []
  for (const item of sorted) {
    const lastRow = rows[rows.length - 1]
    if (!lastRow) {
      rows.push([item])
      continue
    }
    const rowMinY = Math.min(...lastRow.map((r) => r.bounds.minY))
    const rowMaxY = Math.max(...lastRow.map((r) => r.bounds.maxY))
    const overlap = Math.min(rowMaxY, item.bounds.maxY) - Math.max(rowMinY, item.bounds.minY)
    const minH = Math.min(rowMaxY - rowMinY, item.bounds.height)
    if (overlap > minH * 0.25) {
      lastRow.push(item)
    } else {
      rows.push([item])
    }
  }
  return rows
}

export function measureGap(editor: Editor, shapes: TLShape[], axis: 'row' | 'col'): number {
  const items: GapItem[] = []
  for (const shape of shapes) {
    const bounds = editor.getShapePageBounds(shape)
    if (bounds) items.push({ shape, bounds })
  }
  if (items.length < 2) return 0

  if (axis === 'col') {
    const rows = groupIntoRows(items)
    const targetRow = rows.find((r) => r.length >= 2)
    if (!targetRow) return 0
    const sorted = [...targetRow].sort((a, b) => a.bounds.minX - b.bounds.minX)
    return Math.round((sorted[1].bounds.minX - sorted[0].bounds.maxX) * 10) / 10
  }

  const rows = groupIntoRows(items)
  if (rows.length < 2) return 0
  const row0MaxY = Math.max(...rows[0].map((r) => r.bounds.maxY))
  const row1MinY = Math.min(...rows[1].map((r) => r.bounds.minY))
  return Math.round((row1MinY - row0MaxY) * 10) / 10
}

export function applyGapToShapes(
  editor: Editor,
  shapes: TLShape[],
  axis: 'row' | 'col',
  gap: number
): void {
  if (editor.getIsReadonly()) return
  const items: GapItem[] = []
  for (const shape of shapes) {
    if (shape.isLocked) continue
    const bounds = editor.getShapePageBounds(shape)
    if (bounds) items.push({ shape, bounds })
  }
  if (items.length < 2) return

  const updates: TLShapePartial[] = []

  if (axis === 'col') {
    const rows = groupIntoRows(items)
    for (const row of rows) {
      if (row.length < 2) continue
      const sorted = [...row].sort((a, b) => a.bounds.minX - b.bounds.minX)
      let cursorX = sorted[0].bounds.maxX
      for (let i = 1; i < sorted.length; i++) {
        const cur = sorted[i]
        const targetMinX = cursorX + gap
        const dx = targetMinX - cur.bounds.minX
        if (Math.abs(dx) > 0.01) {
          updates.push({
            id: cur.shape.id,
            type: cur.shape.type,
            x: cur.shape.x + dx,
          })
        }
        cursorX = targetMinX + cur.bounds.width
      }
    }
  } else {
    const rows = groupIntoRows(items)
    if (rows.length >= 2) {
      let cursorY = Math.max(...rows[0].map((r) => r.bounds.maxY))
      for (let rIdx = 1; rIdx < rows.length; rIdx++) {
        const row = rows[rIdx]
        const rowMinY = Math.min(...row.map((r) => r.bounds.minY))
        const rowMaxY = Math.max(...row.map((r) => r.bounds.maxY))
        const rowHeight = rowMaxY - rowMinY
        const targetMinY = cursorY + gap
        const dy = targetMinY - rowMinY
        if (Math.abs(dy) > 0.01) {
          for (const item of row) {
            updates.push({
              id: item.shape.id,
              type: item.shape.type,
              y: item.shape.y + dy,
            })
          }
        }
        cursorY = targetMinY + rowHeight
      }
    }
  }

  if (updates.length > 0) {
    editor.markHistoryStoppingPoint(`gap-${axis}`)
    editor.updateShapes(updates)
  }
}
