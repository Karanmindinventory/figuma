import type { Editor, TLFrameShape, TLShapeId } from 'tldraw'
import {
  executeChatActions,
  summarizeCanvasContext,
  type AiChatAction,
} from './geminiAi'

interface BridgeRequestMessage {
  type: 'request'
  id: string
  method: string
  params?: Record<string, unknown>
}

interface BridgeResponseMessage {
  type: 'response'
  id: string
  result?: unknown
  error?: string
}

declare global {
  interface Window {
    __figumaMcpCleanup?: () => void
    __figumaMcpReconnect?: () => void
  }
}

async function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : ''
      const commaIdx = result.indexOf(',')
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result)
    }
    reader.onerror = () => reject(new Error('Failed to encode screenshot blob'))
    reader.readAsDataURL(blob)
  })
}

function clamp(val: unknown, min: number, max: number, fallback: number): number {
  const num = typeof val === 'number' ? val : Number(val)
  if (!Number.isFinite(num)) return fallback
  return Math.min(max, Math.max(min, num))
}

async function handleBridgeRequest(
  editor: Editor,
  method: string,
  params: Record<string, unknown> = {}
): Promise<unknown> {
  switch (method) {
    case 'ping': {
      const page = editor.getCurrentPage()
      return {
        ok: true,
        pageId: page.id,
        pageName: page.name,
        shapeCount: editor.getCurrentPageShapes().length,
        selectedCount: editor.getSelectedShapeIds().length,
      }
    }

    case 'get_canvas_context': {
      const page = editor.getCurrentPage()
      const pageId = editor.getCurrentPageId()
      const frames = editor
        .getCurrentPageShapesSorted()
        .filter((s): s is TLFrameShape => s.type === 'frame' && s.parentId === pageId)
        .map((f) => {
          const b = editor.getShapePageBounds(f.id)
          return {
            id: f.id,
            name: f.props.name || 'Frame',
            x: b ? Math.round(b.minX) : Math.round(f.x),
            y: b ? Math.round(b.minY) : Math.round(f.y),
            w: Math.round(f.props.w),
            h: Math.round(f.props.h),
            childCount: editor.getSortedChildIdsForParent(f.id).length,
          }
        })

      return {
        pageId,
        pageName: page.name,
        shapeCount: editor.getCurrentPageShapes().length,
        selectedIds: editor.getSelectedShapeIds(),
        frames,
        context: summarizeCanvasContext(editor),
      }
    }

    case 'get_canvas_screenshot': {
      const frameId = typeof params.frameId === 'string' && params.frameId.trim()
        ? (params.frameId.trim() as TLShapeId)
        : null
      const requestedIds = Array.isArray(params.shapeIds)
        ? (params.shapeIds.filter((id): id is string => typeof id === 'string') as TLShapeId[])
        : []

      let ids: TLShapeId[]
      if (frameId) {
        const frame = editor.getShape(frameId)
        if (!frame) {
          throw new Error(`Frame "${frameId}" not found on current page.`)
        }
        ids = [frame.id]
      } else if (requestedIds.length > 0) {
        ids = requestedIds.filter((id) => Boolean(editor.getShape(id)))
      } else if (editor.getSelectedShapeIds().length > 0) {
        ids = editor.getSelectedShapeIds()
      } else {
        ids = editor.getCurrentPageShapes().slice(0, 80).map((s) => s.id)
      }

      if (ids.length === 0) {
        return { empty: true, message: 'Canvas is currently empty — no shapes to capture.' }
      }

      const scale = clamp(params.scale, 0.2, 2, 0.75)
      const padding = clamp(params.padding, 0, 80, 16)
      const result = await editor.toImage(ids, {
        format: 'png',
        scale,
        background: true,
        padding,
      })

      if (!result?.blob) {
        throw new Error('Failed to render PNG screenshot from canvas.')
      }

      const base64 = await blobToBase64(result.blob)
      return {
        empty: false,
        mimeType: 'image/png',
        data: base64,
        width: result.width,
        height: result.height,
        capturedShapeCount: ids.length,
      }
    }

    case 'get_shape_details': {
      const rawIds = Array.isArray(params.shapeIds)
        ? (params.shapeIds.filter((id): id is string => typeof id === 'string') as TLShapeId[])
        : editor.getSelectedShapeIds()

      const includeChildren = params.includeChildren !== false
      const shapes = rawIds
        .map((id) => {
          const shape = editor.getShape(id)
          if (!shape) return null
          const bounds = editor.getShapePageBounds(id)
          const meta = shape.meta as Record<string, unknown> | undefined
          const childIds = includeChildren ? editor.getSortedChildIdsForParent(id) : []
          return {
            id: shape.id,
            type: shape.type,
            name: typeof meta?.figumaName === 'string' ? meta.figumaName : undefined,
            parentId: shape.parentId,
            x: shape.x,
            y: shape.y,
            rotation: shape.rotation,
            opacity: shape.opacity,
            isLocked: shape.isLocked,
            pageBounds: bounds
              ? {
                  x: Math.round(bounds.minX),
                  y: Math.round(bounds.minY),
                  w: Math.round(bounds.width),
                  h: Math.round(bounds.height),
                }
              : null,
            props: shape.props,
            meta: shape.meta,
            childIds,
          }
        })
        .filter(Boolean)

      return { count: shapes.length, shapes }
    }

    case 'execute_actions': {
      const actions = Array.isArray(params.actions) ? (params.actions as AiChatAction[]) : []
      if (actions.length === 0) {
        throw new Error('No actions provided.')
      }
      const appliedCount = executeChatActions(editor, actions)
      const page = editor.getCurrentPage()
      return {
        appliedCount,
        pageId: page.id,
        pageName: page.name,
        selectedIds: editor.getSelectedShapeIds(),
        context: summarizeCanvasContext(editor),
      }
    }

    default:
      throw new Error(`Unknown bridge method: ${method}`)
  }
}

export function startFigumaMcpBridge(editor: Editor): () => void {
  if (typeof window === 'undefined') return () => {}

  const env = (import.meta as unknown as { env?: Record<string, unknown> }).env
  const enabled = Boolean(env?.DEV) || env?.VITE_ENABLE_MCP_BRIDGE === 'true'
  if (!enabled) return () => {}

  window.__figumaMcpCleanup?.()

  const rawPort = typeof env?.VITE_FIGUMA_MCP_PORT === 'string' ? env.VITE_FIGUMA_MCP_PORT : '4789'
  const port = Number(rawPort) || 4789
  const wsUrl = `ws://127.0.0.1:${port}`
  const tabId = `tab-${Math.random().toString(36).slice(2, 10)}`

  let ws: WebSocket | null = null
  let disposed = false
  let reconnectTimer: number | null = null
  let retryDelayMs = 2000

  const sendHello = () => {
    if (!ws || ws.readyState !== WebSocket.OPEN) return
    ws.send(
      JSON.stringify({
        type: 'hello',
        tabId,
        title: document.title,
        url: window.location.href,
        visibilityState: document.visibilityState,
      })
    )
  }

  const scheduleReconnect = () => {
    if (disposed || reconnectTimer !== null) return
    reconnectTimer = window.setTimeout(() => {
      reconnectTimer = null
      connect()
    }, retryDelayMs)
    retryDelayMs = Math.min(15000, Math.round(retryDelayMs * 1.5))
  }

  const connect = () => {
    if (disposed) return
    if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
      return
    }

    try {
      const socket = new WebSocket(wsUrl)
      ws = socket

      socket.addEventListener('open', () => {
        retryDelayMs = 2000
        sendHello()
      })

      socket.addEventListener('message', async (event) => {
        let msg: BridgeRequestMessage
        try {
          msg = JSON.parse(String(event.data)) as BridgeRequestMessage
        } catch {
          return
        }
        if (!msg || msg.type !== 'request' || typeof msg.id !== 'string') return

        const reply: BridgeResponseMessage = {
          type: 'response',
          id: msg.id,
        }
        try {
          reply.result = await handleBridgeRequest(editor, msg.method, msg.params)
        } catch (err) {
          reply.error = err instanceof Error ? err.message : String(err)
        }

        if (socket.readyState === WebSocket.OPEN) {
          socket.send(JSON.stringify(reply))
        }
      })

      socket.addEventListener('close', () => {
        if (ws === socket) ws = null
        scheduleReconnect()
      })

      socket.addEventListener('error', () => {
        if (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING) {
          socket.close()
        }
      })
    } catch {
      scheduleReconnect()
    }
  }

  const handleFocusOrVisible = () => {
    if (ws && ws.readyState === WebSocket.OPEN) {
      sendHello()
    } else if (!disposed) {
      retryDelayMs = 2000
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer)
        reconnectTimer = null
      }
      connect()
    }
  }

  window.addEventListener('focus', handleFocusOrVisible)
  document.addEventListener('visibilitychange', handleFocusOrVisible)

  window.__figumaMcpReconnect = handleFocusOrVisible

  const cleanup = () => {
    disposed = true
    window.removeEventListener('focus', handleFocusOrVisible)
    document.removeEventListener('visibilitychange', handleFocusOrVisible)
    if (reconnectTimer !== null) {
      window.clearTimeout(reconnectTimer)
      reconnectTimer = null
    }
    if (ws) {
      ws.close()
      ws = null
    }
    if (window.__figumaMcpCleanup === cleanup) {
      delete window.__figumaMcpCleanup
    }
    if (window.__figumaMcpReconnect === handleFocusOrVisible) {
      delete window.__figumaMcpReconnect
    }
  }

  window.__figumaMcpCleanup = cleanup
  connect()
  return cleanup
}
