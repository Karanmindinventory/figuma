import { forwardRef, useCallback, useEffect, useState, type ComponentProps } from 'react'
import {
  DefaultDashStyle,
  DefaultFontStyle,
  DefaultHorizontalAlignStyle,
  DefaultShapeWrapper,
  Tldraw,
  useEditor,
  useValue,
  type Editor,
  type TLComponents,
  type TLShape,
  type VecLike,
} from 'tldraw'
import 'tldraw/tldraw.css'
import './App.css'
import { BottomToolbar } from './components/BottomToolbar'
import { CanvasContextMenu, type ContextMenuState } from './components/CanvasContextMenu'
import { CommentsOverlay } from './components/CommentsOverlay'
import { DistanceGuidesOverlay } from './components/DistanceGuidesOverlay'
import { FrameAiOverlay } from './components/FrameAiOverlay'
import { LayersPanel } from './components/LayersPanel'
import { PixelGridOverlay } from './components/PixelGridOverlay'
import { RightPanel } from './components/RightPanel'
import { ClippedFrameShapeUtil } from './shapes/ClippedFrameShapeUtil'
import { CommentTool } from './tools/CommentTool'
import {
  copySelectionToInternalClipboard,
  getInternalClipboard,
  pasteFromInternalClipboard,
} from './utils/crossPageClipboard'
import { exportSelectionToSvgString } from './utils/exportShapes'
import { hasFigmaClipboardData, importFigmaClipboardHtml } from './utils/figmaKiwi'
import {
  getImageDimensions,
  insertImageShapeOnEditor,
  readBlobAsDataUrl,
} from './utils/imageClipboard'
import { extractSvgFromText, prepareSvgAsset } from './utils/svgImport'
import { startFigumaMcpBridge } from './utils/mcpBridge'
import {
  SmartArrowShapeUtil,
  SmartBookmarkShapeUtil,
  SmartDrawShapeUtil,
  SmartEmbedShapeUtil,
  SmartGeoShapeUtil,
  SmartImageShapeUtil,
  SmartLineShapeUtil,
  SmartNoteShapeUtil,
  SmartTextShapeUtil,
  SmartVideoShapeUtil,
} from './shapes/SmartSnapShapeUtils'

const CUSTOM_TOOLS = [CommentTool]

const CUSTOM_SHAPE_UTILS = [
  ClippedFrameShapeUtil,
  SmartGeoShapeUtil,
  SmartDrawShapeUtil,
  SmartLineShapeUtil,
  SmartArrowShapeUtil,
  SmartTextShapeUtil,
  SmartNoteShapeUtil,
  SmartImageShapeUtil,
  SmartVideoShapeUtil,
  SmartEmbedShapeUtil,
  SmartBookmarkShapeUtil,
]

const HiddenAwareShapeWrapper = forwardRef<
  HTMLDivElement,
  ComponentProps<typeof DefaultShapeWrapper>
>(function HiddenAwareShapeWrapper({ shape, style, ...props }, ref) {
  const editor = useEditor()
  const isHidden = useValue(
    'shape-hidden',
    () => editor.isShapeHidden(shape.id),
    [editor, shape.id]
  )
  return (
    <DefaultShapeWrapper
      ref={ref}
      shape={shape}
      style={isHidden ? { ...style, display: 'none' } : style}
      {...props}
    />
  )
})

function ClipboardAndContextHandler() {
  const editor = useEditor()
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null)

  const insertImageShape = useCallback(
    (opts: {
      src: string
      w: number
      h: number
      mimeType: string
      name: string
      historyLabel: string
      point?: VecLike
    }) => {
      insertImageShapeOnEditor(editor, opts)
    },
    [editor]
  )

  const pasteFromSystemClipboard = useCallback(
    async (point?: VecLike) => {
      if (!navigator.clipboard) return
      try {
        if (navigator.clipboard.read) {
          const items = await navigator.clipboard.read()
          for (const item of items) {
            if (item.types.includes('text/html')) {
              const htmlBlob = await item.getType('text/html')
              const html = await htmlBlob.text()
              if (hasFigmaClipboardData(html) && importFigmaClipboardHtml(editor, html, { point })) {
                return
              }
            }
            const imageType = item.types.find((t) => t.startsWith('image/'))
            if (imageType) {
              const blob = await item.getType(imageType)
              if (imageType === 'image/svg+xml') {
                const svgText = extractSvgFromText(await blob.text())
                if (svgText) {
                  const { dataUrl, w, h } = prepareSvgAsset(svgText)
                  insertImageShape({
                    src: dataUrl,
                    w,
                    h,
                    mimeType: 'image/svg+xml',
                    name: 'Pasted SVG',
                    historyLabel: 'paste-svg',
                    point,
                  })
                  return
                }
              }
              const src = await readBlobAsDataUrl(blob)
              const { w, h } = await getImageDimensions(src)
              insertImageShape({
                src,
                w,
                h,
                mimeType: imageType,
                name: 'Pasted Image',
                historyLabel: 'paste-image',
                point,
              })
              return
            }
          }
        }
        const text = await navigator.clipboard.readText()
        const svgText = extractSvgFromText(text)
        if (svgText) {
          const { dataUrl, w, h } = prepareSvgAsset(svgText)
          insertImageShape({
            src: dataUrl,
            w,
            h,
            mimeType: 'image/svg+xml',
            name: 'Pasted SVG',
            historyLabel: 'paste-svg',
            point,
          })
          return
        }
        if (text) {
          await editor.putExternalContent({ type: 'text', text, point })
        }
      } catch {
      }
    },
    [editor, insertImageShape]
  )

  useEffect(() => {
    let lastWrittenMarker: string | null = null
    let lastWrittenSvg: string | null = null

    const isTextInputActive = (target: HTMLElement | null) =>
      Boolean(
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable ||
          target.closest('.figuma-ai-chat') ||
          target.closest('.figuma-frame-ai-anchor'))
      )

    const writeCopyToEvent = (e: ClipboardEvent, isCut: boolean) => {
      if (isTextInputActive(e.target as HTMLElement | null)) return
      if (!isCut && window.getSelection()?.toString()) return
      if (editor.getEditingShapeId() !== null) return

      const selectedIds = editor.getSelectedShapeIds()
      if (selectedIds.length === 0) return

      const internal = copySelectionToInternalClipboard(editor, selectedIds)
      const marker = internal ? `figuma-selection:${internal.signature}` : `figuma-selection:${selectedIds.length}`
      lastWrittenMarker = marker

      if (e.clipboardData) {
        e.preventDefault()
        e.stopImmediatePropagation()
        e.clipboardData.setData('text/plain', marker)
      }

      void exportSelectionToSvgString(editor, selectedIds).then((svg) => {
        if (!svg) return
        lastWrittenSvg = svg
        if (navigator.clipboard?.writeText) {
          void navigator.clipboard.writeText(svg).catch(() => { })
        }
      })

      if (isCut) {
        editor.markHistoryStoppingPoint('cut')
        editor.deleteShapes(selectedIds)
      }
    }

    const handleCopy = (e: ClipboardEvent) => writeCopyToEvent(e, false)
    const handleCut = (e: ClipboardEvent) => writeCopyToEvent(e, true)

    const handlePaste = async (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null
      if (isTextInputActive(target)) return
      if (editor.getEditingShapeId() !== null) return

      const htmlText = e.clipboardData?.getData('text/html') ?? ''
      const plainText = e.clipboardData?.getData('text/plain') ?? ''

      const internal = getInternalClipboard()
      const isOurOwnCopy =
        (lastWrittenMarker && plainText === lastWrittenMarker) ||
        (lastWrittenSvg && plainText.trim() === lastWrittenSvg.trim()) ||
        plainText.startsWith('figuma-selection:')

      if (internal && (isOurOwnCopy || (!htmlText && !plainText && !e.clipboardData?.items?.length))) {
        e.preventDefault()
        e.stopImmediatePropagation()
        pasteFromInternalClipboard(editor)
        return
      }

      if (htmlText && hasFigmaClipboardData(htmlText)) {
        if (importFigmaClipboardHtml(editor, htmlText)) {
          e.preventDefault()
          e.stopImmediatePropagation()
          return
        }
      }

      const items = e.clipboardData?.items
      if (items) {
        for (const item of Array.from(items)) {
          if (!item.type.startsWith('image/')) continue
          const file = item.getAsFile()
          if (!file) continue
          e.preventDefault()
          e.stopImmediatePropagation()

          try {
            if (file.type === 'image/svg+xml') {
              const rawSvg = await file.text()
              const svgText = extractSvgFromText(rawSvg)
              if (svgText) {
                const { dataUrl, w, h } = prepareSvgAsset(svgText)
                insertImageShape({
                  src: dataUrl,
                  w,
                  h,
                  mimeType: 'image/svg+xml',
                  name: file.name || 'Pasted SVG',
                  historyLabel: 'paste-svg',
                })
                return
              }
            }
            const src = await readBlobAsDataUrl(file)
            const { w, h } = await getImageDimensions(src)
            insertImageShape({
              src,
              w,
              h,
              mimeType: file.type || 'image/png',
              name: file.name || 'Pasted Image',
              historyLabel: 'paste-image',
            })
          } catch {
          }
          return
        }
      }
      const svgText = extractSvgFromText(plainText) ?? extractSvgFromText(htmlText)
      if (svgText) {
        e.preventDefault()
        e.stopImmediatePropagation()
        try {
          const { dataUrl, w, h } = prepareSvgAsset(svgText)
          insertImageShape({
            src: dataUrl,
            w,
            h,
            mimeType: 'image/svg+xml',
            name: 'Pasted SVG',
            historyLabel: 'paste-svg',
          })
        } catch {
        }
        return
      }

      if (internal) {
        e.preventDefault()
        e.stopImmediatePropagation()
        pasteFromInternalClipboard(editor)
      }
    }

    const handleContextMenu = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null
      if (
        target?.closest('.figuma-layers-panel') ||
        target?.closest('.figuma-right-panel') ||
        target?.closest('.figuma-bottom-toolbar') ||
        target?.closest('.figuma-context-menu')
      ) {
        return
      }
      e.preventDefault()
      const pagePoint = editor.screenToPage({ x: e.clientX, y: e.clientY })
      setContextMenu({ x: e.clientX, y: e.clientY, pagePoint })
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return
      if (e.key !== ']' && e.key !== '[') return

      const target = e.target as HTMLElement | null
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return
      }
      if (editor.getEditingShapeId() !== null) return

      const selectedIds = editor.getSelectedShapeIds()
      if (selectedIds.length === 0) return

      e.preventDefault()
      if (e.key === ']') {
        editor.markHistoryStoppingPoint('bring-to-front')
        editor.bringToFront(selectedIds)
      } else {
        editor.markHistoryStoppingPoint('send-to-back')
        editor.sendToBack(selectedIds)
      }
      setContextMenu(null)
    }

    window.addEventListener('copy', handleCopy, { capture: true })
    window.addEventListener('cut', handleCut, { capture: true })
    window.addEventListener('paste', handlePaste, { capture: true })
    window.addEventListener('contextmenu', handleContextMenu)
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('copy', handleCopy, { capture: true })
      window.removeEventListener('cut', handleCut, { capture: true })
      window.removeEventListener('paste', handlePaste, { capture: true })
      window.removeEventListener('contextmenu', handleContextMenu)
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [editor, insertImageShape])

  return (
    <CanvasContextMenu
      menu={contextMenu}
      onClose={() => setContextMenu(null)}
      onPasteFromSystemClipboard={pasteFromSystemClipboard}
    />
  )
}

function GifLoadingScreen({ fading = false }: { fading?: boolean }) {
  return (
    <div
      className={`figuma-loading-screen${fading ? ' is-fading' : ''}`}
      aria-busy="true"
      aria-label="Loading"
    >
      <img
        src="/loading.gif"
        alt="Loading..."
        className="figuma-loading-gif"
        width={100}
        height={100}
      />
    </div>
  )
}

function McpBridgeSync() {
  const editor = useEditor()

  useEffect(() => {
    return startFigumaMcpBridge(editor)
  }, [editor])

  return null
}

function PageTitleSync() {
  const editor = useEditor()
  const pageName = useValue(
    'current-page-name',
    () => editor.getCurrentPage()?.name?.trim() || 'karMa',
    [editor]
  )

  useEffect(() => {
    document.title = pageName + " | KarMa"
  }, [pageName])

  return null
}

function CanvasInFrontOverlays() {
  return (
    <>
      <PixelGridOverlay />
      <DistanceGuidesOverlay />
      <CommentsOverlay />
    </>
  )
}

const getShapeVisibility = (shape: TLShape) =>
  (shape.meta as Record<string, unknown> | undefined)?.figumaHidden
    ? 'hidden'
    : 'inherit'

const TLDRAW_COMPONENTS: TLComponents = {
  ContextMenu: null,
  LoadingScreen: GifLoadingScreen,
  InFrontOfTheCanvas: CanvasInFrontOverlays,
  ShapeWrapper: HiddenAwareShapeWrapper,
}

function App() {
  const [loaderPhase, setLoaderPhase] = useState<'visible' | 'fading' | 'hidden'>('visible')

  useEffect(() => {
    if (loaderPhase !== 'fading') return
    const timer = window.setTimeout(() => setLoaderPhase('hidden'), 200)
    return () => window.clearTimeout(timer)
  }, [loaderPhase])

  const handleMount = useCallback((editor: Editor) => {
    editor.user.updateUserPreferences({ isSnapMode: true })
    editor.setCameraOptions({
      zoomSteps: [0.02, 0.05, 0.1, 0.25, 0.5, 1, 2, 4, 8, 16, 32, 64, 128, 256],
    })
    editor.setStyleForNextShapes(DefaultDashStyle, 'solid')
    editor.setStyleForNextShapes(DefaultFontStyle, 'sans')
    editor.setStyleForNextShapes(DefaultHorizontalAlignStyle, 'start')
    editor.registerExternalContentHandler('url', async ({ url, point }) => {
      await editor.putExternalContent({ type: 'text', text: url, point })
    })
    editor.updateThemes((themes) => {
      themes.default.colors.light.brushFill = 'rgba(255, 0, 0, 0.22)'
      themes.default.colors.light.brushStroke = 'rgba(255, 255, 255, 0.85)'
      themes.default.colors.dark.brushFill = 'rgba(255, 0, 0, 0.22)'
      themes.default.colors.dark.brushStroke = 'rgba(255, 0, 0, 0.85)'
      return themes
    })
    setLoaderPhase((prev) => (prev === 'visible' ? 'fading' : prev))
  }, [])

  return (
    <div
      style={{ position: 'fixed', inset: 0 }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <Tldraw
        hideUi
        persistenceKey="karma-canvas"
        tools={CUSTOM_TOOLS}
        shapeUtils={CUSTOM_SHAPE_UTILS}
        getShapeVisibility={getShapeVisibility}
        onMount={handleMount}
        components={TLDRAW_COMPONENTS}
      >
        <ClipboardAndContextHandler />
        <McpBridgeSync />
        <PageTitleSync />
        <LayersPanel />
        <RightPanel />
        <BottomToolbar />
        <FrameAiOverlay />
      </Tldraw>
      {loaderPhase !== 'hidden' && <GifLoadingScreen fading={loaderPhase === 'fading'} />}
    </div>
  )
}

export default App
