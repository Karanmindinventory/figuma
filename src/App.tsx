import { forwardRef, useCallback, useEffect, useState, type ComponentProps } from 'react'
import {
  AssetRecordType,
  createShapeId,
  DefaultDashStyle,
  DefaultShapeWrapper,
  Tldraw,
  useEditor,
  useValue,
  type TLAssetId,
  type VecLike,
} from 'tldraw'
import 'tldraw/tldraw.css'
import './App.css'
import { BottomToolbar } from './components/BottomToolbar'
import { CanvasContextMenu, type ContextMenuState } from './components/CanvasContextMenu'
import { DistanceGuidesOverlay } from './components/DistanceGuidesOverlay'
import { LayersPanel } from './components/LayersPanel'
import { RightPanel } from './components/RightPanel'
import { ClippedFrameShapeUtil } from './shapes/ClippedFrameShapeUtil'
import {
  copySelectionToInternalClipboard,
  getInternalClipboard,
  pasteFromInternalClipboard,
} from './utils/crossPageClipboard'
import { exportSelectionToSvgString } from './utils/exportShapes'
import { hasFigmaClipboardData, importFigmaClipboardHtml } from './utils/figmaKiwi'
import {
  getImageDimensions,
  readBlobAsDataUrl,
} from './utils/imageClipboard'
import { extractSvgFromText, prepareSvgAsset } from './utils/svgImport'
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
  const isHidden = Boolean(
    (shape.meta as Record<string, unknown> | undefined)?.figumaHidden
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
      const maxDim = 640
      const scale = Math.min(1, maxDim / Math.max(opts.w, opts.h))
      const finalW = Math.max(8, Math.round(opts.w * scale))
      const finalH = Math.max(8, Math.round(opts.h * scale))

      const assetId: TLAssetId = AssetRecordType.createId()
      const shapeId = createShapeId()
      const center = opts.point ?? editor.getViewportPageBounds().center

      editor.markHistoryStoppingPoint(opts.historyLabel)
      editor.createAssets([
        {
          id: assetId,
          type: 'image',
          typeName: 'asset',
          props: {
            name: opts.name,
            src: opts.src,
            w: opts.w,
            h: opts.h,
            mimeType: opts.mimeType,
            isAnimated: false,
          },
          meta: {},
        },
      ])
      editor.createShape({
        id: shapeId,
        type: 'image',
        x: Math.round(center.x - finalW / 2),
        y: Math.round(center.y - finalH / 2),
        props: {
          assetId,
          w: finalW,
          h: finalH,
        },
      })
      editor.select(shapeId)
      editor.setCurrentTool('select')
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
        }
      } catch {
        // Clipboard permission denied or empty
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
          target.isContentEditable)
      )

    const writeCopyToEvent = (e: ClipboardEvent, isCut: boolean) => {
      if (isTextInputActive(e.target as HTMLElement | null)) return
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

      // Async-write clean SVG to system clipboard so pasting into Figma creates native Figma layers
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

      // 1. Zero-lag internal cross-page paste when clipboard holds our own copy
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

      // 2. External Figma binary (`fig-kiwi`) paste
      if (htmlText && hasFigmaClipboardData(htmlText)) {
        if (importFigmaClipboardHtml(editor, htmlText)) {
          e.preventDefault()
          e.stopImmediatePropagation()
          return
        }
      }

      // 3. Clipboard image files (PNG / JPEG / SVG)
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
            // Ignore invalid clipboard image data
          }
          return
        }
      }

      // 4. SVG markup in plain text / HTML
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
          // Ignore invalid SVG markup
        }
        return
      }

      // 5. Fallback to internal clipboard if system clipboard had nothing else
      if (internal) {
        e.preventDefault()
        e.stopImmediatePropagation()
        pasteFromInternalClipboard(editor)
      }
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      if (isTextInputActive(e.target as HTMLElement | null)) return
      if (editor.getEditingShapeId() !== null) return

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'd') {
        const selectedIds = editor.getSelectedShapeIds()
        if (selectedIds.length > 0) {
          e.preventDefault()
          editor.markHistoryStoppingPoint('duplicate')
          editor.duplicateShapes(selectedIds, { x: 16, y: 16 })
        }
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

    window.addEventListener('copy', handleCopy, { capture: true })
    window.addEventListener('cut', handleCut, { capture: true })
    window.addEventListener('paste', handlePaste, { capture: true })
    window.addEventListener('keydown', handleKeyDown)
    window.addEventListener('contextmenu', handleContextMenu)
    return () => {
      window.removeEventListener('copy', handleCopy, { capture: true })
      window.removeEventListener('cut', handleCut, { capture: true })
      window.removeEventListener('paste', handlePaste, { capture: true })
      window.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('contextmenu', handleContextMenu)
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

function App() {
  const [loaderPhase, setLoaderPhase] = useState<'visible' | 'fading' | 'hidden'>('visible')

  useEffect(() => {
    if (loaderPhase !== 'fading') return
    const timer = window.setTimeout(() => setLoaderPhase('hidden'), 200)
    return () => window.clearTimeout(timer)
  }, [loaderPhase])

  return (
    <div
      style={{ position: 'fixed', inset: 0 }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <Tldraw
        hideUi
        persistenceKey="karma-canvas"
        shapeUtils={CUSTOM_SHAPE_UTILS}
        onMount={(editor) => {
          editor.user.updateUserPreferences({ isSnapMode: true })
          editor.setStyleForNextShapes(DefaultDashStyle, 'solid')
          editor.updateThemes((themes) => {
            themes.default.colors.light.brushFill = 'rgba(255, 0, 0, 0.22)'
            themes.default.colors.light.brushStroke = 'rgba(255, 255, 255, 0.85)'
            themes.default.colors.dark.brushFill = 'rgba(255, 0, 0, 0.22)'
            themes.default.colors.dark.brushStroke = 'rgba(255, 0, 0, 0.85)'
            return themes
          })
          setLoaderPhase((prev) => (prev === 'visible' ? 'fading' : prev))
        }}
        components={{
          ContextMenu: null,
          LoadingScreen: GifLoadingScreen,
          InFrontOfTheCanvas: DistanceGuidesOverlay,
          ShapeWrapper: HiddenAwareShapeWrapper,
        }}
      >
        <ClipboardAndContextHandler />
        <PageTitleSync />
        <LayersPanel />
        <RightPanel />
        <BottomToolbar />
      </Tldraw>
      {loaderPhase !== 'hidden' && <GifLoadingScreen fading={loaderPhase === 'fading'} />}
    </div>
  )
}

export default App
