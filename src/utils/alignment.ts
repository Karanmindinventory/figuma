import { type Editor, type TLShape, type TLShapeId } from 'tldraw'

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

