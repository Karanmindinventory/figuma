import { useEffect, useRef, useState } from 'react'
import { useEditor, useValue, type TLPageId, type VecLike } from 'tldraw'
import {
  copySelectionToInternalClipboard,
  getInternalClipboard,
  pasteFromInternalClipboard,
  transferSelectionToPage,
} from '../utils/crossPageClipboard'
import { exportSelectionToSvgString } from '../utils/exportShapes'
import './CanvasContextMenu.css'

export interface ContextMenuState {
  x: number
  y: number
  pagePoint: VecLike
}

interface CanvasContextMenuProps {
  menu: ContextMenuState | null
  onClose: () => void
  onPasteFromSystemClipboard: (point?: VecLike) => Promise<void>
}

function writeHtmlToClipboardViaExecCommand(html: string, plainText?: string): boolean {
  const onCopy = (e: ClipboardEvent) => {
    e.preventDefault()
    e.stopImmediatePropagation()
    e.clipboardData?.setData('text/html', html)
    if (plainText) {
      e.clipboardData?.setData('text/plain', plainText)
    }
  }
  document.addEventListener('copy', onCopy, { capture: true })
  try {
    return document.execCommand('copy')
  } finally {
    document.removeEventListener('copy', onCopy, { capture: true })
  }
}

export function CanvasContextMenu({
  menu,
  onClose,
  onPasteFromSystemClipboard,
}: CanvasContextMenuProps) {
  const editor = useEditor()
  const menuRef = useRef<HTMLDivElement>(null)
  const [openSubmenu, setOpenSubmenu] = useState<'copy' | 'move' | null>(null)

  const selectedIds = useValue(
    'context-menu-selected-ids',
    () => editor.getSelectedShapeIds(),
    [editor]
  )
  const pages = useValue('context-menu-pages', () => editor.getPages(), [editor])
  const currentPageId = useValue(
    'context-menu-current-page',
    () => editor.getCurrentPageId(),
    [editor]
  )

  useEffect(() => {
    if (!menu) return

    const handlePointerDown = (e: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpenSubmenu(null)
        onClose()
      }
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenSubmenu(null)
        onClose()
      }
    }

    window.addEventListener('pointerdown', handlePointerDown, { capture: true })
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown, { capture: true })
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [menu, onClose])

  if (!menu) return null

  const hasSelection = selectedIds.length > 0
  const hasInternalClipboard = Boolean(getInternalClipboard())
  const otherPages = pages.filter((p) => p.id !== currentPageId)
  const isMac = typeof navigator !== 'undefined' && /mac/i.test(navigator.platform)
  const mod = isMac ? '⌘' : 'Ctrl+'

  const left = Math.min(menu.x, window.innerWidth - 230)
  const top = Math.min(menu.y, window.innerHeight - 390)

  const handleCopy = () => {
    if (!hasSelection) return
    copySelectionToInternalClipboard(editor, selectedIds)
    void exportSelectionToSvgString(editor, selectedIds).then((svg) => {
      if (svg && navigator.clipboard?.writeText) {
        void navigator.clipboard.writeText(svg).catch(() => { })
      }
    })
    onClose()
  }

  const handleCopyAsSvg = async () => {
    if (!hasSelection) return
    onClose()
    const svg = await exportSelectionToSvgString(editor, selectedIds)
    if (!svg) return
    try {
      await navigator.clipboard.writeText(svg)
    } catch {
      writeHtmlToClipboardViaExecCommand(svg, svg)
    }
  }

  const handleCut = () => {
    if (!hasSelection) return
    copySelectionToInternalClipboard(editor, selectedIds)
    void exportSelectionToSvgString(editor, selectedIds).then((svg) => {
      if (svg && navigator.clipboard?.writeText) {
        void navigator.clipboard.writeText(svg).catch(() => { })
      }
    })
    editor.markHistoryStoppingPoint('cut')
    editor.deleteShapes(selectedIds)
    onClose()
  }

  const handlePasteHere = async () => {
    const point = menu.pagePoint
    onClose()
    if (hasInternalClipboard) {
      pasteFromInternalClipboard(editor, { point })
      return
    }
    await onPasteFromSystemClipboard(point)
  }

  const handleDuplicate = () => {
    if (!hasSelection) return
    editor.markHistoryStoppingPoint('duplicate')
    editor.duplicateShapes(selectedIds, { x: 16, y: 16 })
    onClose()
  }

  const handleBringToFront = () => {
    if (!hasSelection) return
    editor.markHistoryStoppingPoint('bring-to-front')
    editor.bringToFront(selectedIds)
    onClose()
  }

  const handleSendToBack = () => {
    if (!hasSelection) return
    editor.markHistoryStoppingPoint('send-to-back')
    editor.sendToBack(selectedIds)
    onClose()
  }

  const handleTransferToPage = (targetPageId: TLPageId, mode: 'copy' | 'move') => {
    transferSelectionToPage(editor, targetPageId, mode, selectedIds)
    onClose()
  }

  const handleDelete = () => {
    if (!hasSelection) return
    editor.markHistoryStoppingPoint('delete')
    editor.deleteShapes(selectedIds)
    onClose()
  }

  return (
    <div
      ref={menuRef}
      className="figuma-context-menu"
      style={{ left, top }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <button
        type="button"
        className="figuma-context-menu-item"
        disabled={!hasSelection}
        onClick={handleCopy}
      >
        <span>Copy</span>
        <span className="figuma-context-menu-shortcut">{mod}C</span>
      </button>

      <button
        type="button"
        className="figuma-context-menu-item"
        disabled={!hasSelection}
        onClick={() => void handleCopyAsSvg()}
      >
        <span>Copy as SVG (Figma)</span>
      </button>

      <button
        type="button"
        className="figuma-context-menu-item"
        disabled={!hasSelection}
        onClick={handleCut}
      >
        <span>Cut</span>
        <span className="figuma-context-menu-shortcut">{mod}X</span>
      </button>

      <button
        type="button"
        className="figuma-context-menu-item"
        onClick={() => void handlePasteHere()}
      >
        <span>Paste here</span>
        <span className="figuma-context-menu-shortcut">{mod}V</span>
      </button>

      <button
        type="button"
        className="figuma-context-menu-item"
        disabled={!hasSelection}
        onClick={handleDuplicate}
      >
        <span>Duplicate</span>
        <span className="figuma-context-menu-shortcut">{mod}D</span>
      </button>

      <div className="figuma-context-menu-sep" />

      <button
        type="button"
        className="figuma-context-menu-item"
        disabled={!hasSelection}
        onClick={handleBringToFront}
      >
        <span>Bring to front</span>
        <span className="figuma-context-menu-shortcut">]</span>
      </button>

      <button
        type="button"
        className="figuma-context-menu-item"
        disabled={!hasSelection}
        onClick={handleSendToBack}
      >
        <span>Send to back</span>
        <span className="figuma-context-menu-shortcut">[</span>
      </button>

      {otherPages.length > 0 && (
        <>
          <div className="figuma-context-menu-sep" />

          <div
            className="figuma-context-submenu-wrap"
            onMouseEnter={() => setOpenSubmenu('copy')}
            onMouseLeave={() => setOpenSubmenu(null)}
          >
            <button
              type="button"
              className="figuma-context-menu-item"
              disabled={!hasSelection}
            >
              <span>Copy to page</span>
              <span className="figuma-context-menu-shortcut">▸</span>
            </button>
            {openSubmenu === 'copy' && hasSelection && (
              <div className="figuma-context-submenu">
                {otherPages.map((page) => (
                  <button
                    key={page.id}
                    type="button"
                    className="figuma-context-menu-item"
                    onClick={() => handleTransferToPage(page.id, 'copy')}
                  >
                    <span>{page.name}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div
            className="figuma-context-submenu-wrap"
            onMouseEnter={() => setOpenSubmenu('move')}
            onMouseLeave={() => setOpenSubmenu(null)}
          >
            <button
              type="button"
              className="figuma-context-menu-item"
              disabled={!hasSelection}
            >
              <span>Move to page</span>
              <span className="figuma-context-menu-shortcut">▸</span>
            </button>
            {openSubmenu === 'move' && hasSelection && (
              <div className="figuma-context-submenu">
                {otherPages.map((page) => (
                  <button
                    key={page.id}
                    type="button"
                    className="figuma-context-menu-item"
                    onClick={() => handleTransferToPage(page.id, 'move')}
                  >
                    <span>{page.name}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </>
      )}

      <div className="figuma-context-menu-sep" />

      <button
        type="button"
        className="figuma-context-menu-item is-danger"
        disabled={!hasSelection}
        onClick={handleDelete}
      >
        <span>Delete</span>
        <span className="figuma-context-menu-shortcut">Del</span>
      </button>
    </div>
  )
}
