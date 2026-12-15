import { type Editor, type TLContent, type TLPageId, type TLShapeId, type VecLike } from 'tldraw'

interface InternalClipboardState {
  content: TLContent
  sourcePageId: TLPageId
  copiedAt: number
  signature: string
}

let internalClipboard: InternalClipboardState | null = null

export const FIGUMA_CLIPBOARD_MARKER = 'data-figuma-clipboard="1"'

function computeSignature(content: TLContent): string {
  const ids = content.shapes.map((s) => `${s.id}:${s.x}:${s.y}`).join('|')
  return `${content.shapes.length}:${ids}`
}

export function getInternalClipboard(): InternalClipboardState | null {
  return internalClipboard
}

export function clearInternalClipboard(): void {
  internalClipboard = null
}

/**
 * Synchronously snapshots the selected shapes (and their descendants, bindings,
 * and assets) into an in-memory buffer for zero-lag cross-page paste.
 */
export function copySelectionToInternalClipboard(
  editor: Editor,
  shapeIds?: TLShapeId[]
): InternalClipboardState | null {
  const ids = shapeIds && shapeIds.length > 0 ? shapeIds : editor.getSelectedShapeIds()
  if (ids.length === 0) return null

  const content = editor.getContentFromCurrentPage(ids)
  if (!content || content.shapes.length === 0) return null

  internalClipboard = {
    content,
    sourcePageId: editor.getCurrentPageId(),
    copiedAt: Date.now(),
    signature: computeSignature(content),
  }
  return internalClipboard
}

/**
 * Pastes the in-memory clipboard onto the current page with zero lag.
 * - On a different page without an explicit point, preserves original coordinates (like Figma).
 * - On the same page without an explicit point, offsets slightly so duplicates are visible.
 * - With an explicit point (e.g. "Paste here"), centers the pasted bounds at that point.
 */
export function pasteFromInternalClipboard(
  editor: Editor,
  options?: { point?: VecLike; preservePosition?: boolean }
): boolean {
  if (!internalClipboard || internalClipboard.content.shapes.length === 0) {
    return false
  }

  const { content, sourcePageId } = internalClipboard
  const currentPageId = editor.getCurrentPageId()
  const isSamePage = sourcePageId === currentPageId

  editor.markHistoryStoppingPoint('paste-internal')

  if (options?.point) {
    editor.putContentOntoCurrentPage(content, {
      point: options.point,
      select: true,
    })
    return true
  }

  if (isSamePage && !options?.preservePosition) {
    const shifted: TLContent = {
      ...content,
      shapes: content.shapes.map((s) =>
        content.rootShapeIds.includes(s.id)
          ? { ...s, x: s.x + 16, y: s.y + 16 }
          : s
      ),
    }
    editor.putContentOntoCurrentPage(shifted, { select: true })
    // Update stored position so repeated Ctrl+V cascades neatly
    internalClipboard = {
      ...internalClipboard,
      content: shifted,
    }
    return true
  }

  // Different page: paste at exact original coordinates (Figma behavior)
  editor.putContentOntoCurrentPage(content, { select: true })
  return true
}

/**
 * Directly copies or moves the current selection to another page with zero lag.
 */
export function transferSelectionToPage(
  editor: Editor,
  targetPageId: TLPageId,
  mode: 'copy' | 'move',
  shapeIds?: TLShapeId[]
): boolean {
  const ids = shapeIds && shapeIds.length > 0 ? shapeIds : editor.getSelectedShapeIds()
  if (ids.length === 0) return false
  if (targetPageId === editor.getCurrentPageId()) return false

  const content = editor.getContentFromCurrentPage(ids)
  if (!content || content.shapes.length === 0) return false

  editor.markHistoryStoppingPoint(mode === 'move' ? 'move-to-page' : 'copy-to-page')

  if (mode === 'move') {
    editor.deleteShapes(ids)
  }

  editor.setCurrentPage(targetPageId)
  editor.putContentOntoCurrentPage(content, { select: true })
  return true
}

