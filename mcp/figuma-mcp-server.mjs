#!/usr/bin/env node
import crypto from 'node:crypto'
import http from 'node:http'
import readline from 'node:readline'

const HOST = '127.0.0.1'
const PORT = Number(process.env.FIGUMA_MCP_PORT || 4789) || 4789
const RPC_TIMEOUT_MS = 30_000
const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11'

const SUPPORTED_PROTOCOL_VERSIONS = new Set([
  '2024-11-05',
  '2025-03-26',
  '2025-06-18',
])

function log(...args) {
  process.stderr.write(`[figuma-mcp] ${args.map(String).join(' ')}\n`)
}

// ---------------------------------------------------------------------------
// Minimal RFC 6455 WebSocket Server (zero external dependencies)
// ---------------------------------------------------------------------------
                                                                  
function encodeWsFrame(opcode, payloadBuffer = Buffer.alloc(0)) {
  const len = payloadBuffer.length
  let header
  if (len < 126) {
    header = Buffer.alloc(2)
    header[0] = 0x80 | (opcode & 0x0f)
    header[1] = len
  } else if (len < 65536) {
    header = Buffer.alloc(4)
    header[0] = 0x80 | (opcode & 0x0f)
    header[1] = 126
    header.writeUInt16BE(len, 2)
  } else {
    header = Buffer.alloc(10)
    header[0] = 0x80 | (opcode & 0x0f)
    header[1] = 127
    header.writeBigUInt64BE(BigInt(len), 2)
  }
  return Buffer.concat([header, payloadBuffer])
}

function sendWsText(socket, text) {
  if (!socket.writable || socket.destroyed) return false
  socket.write(encodeWsFrame(0x1, Buffer.from(text, 'utf8')))
  return true
}

function attachWsDecoder(socket, onMessage, onClose) {
  let buffer = Buffer.alloc(0)
  let fragOpcode = null
  let fragChunks = []

  socket.on('data', (chunk) => {
    buffer = Buffer.concat([buffer, chunk])

    while (buffer.length >= 2) {
      const b0 = buffer[0]
      const b1 = buffer[1]
      const fin = (b0 & 0x80) !== 0
      const opcode = b0 & 0x0f
      const masked = (b1 & 0x80) !== 0
      let payloadLen = b1 & 0x7f
      let offset = 2

      if (payloadLen === 126) {
        if (buffer.length < 4) return
        payloadLen = buffer.readUInt16BE(2)
        offset = 4
      } else if (payloadLen === 127) {
        if (buffer.length < 10) return
        const bigLen = buffer.readBigUInt64BE(2)
        if (bigLen > BigInt(64 * 1024 * 1024)) {
          socket.destroy()
          return
        }
        payloadLen = Number(bigLen)
        offset = 10
      }

      const maskLen = masked ? 4 : 0
      if (buffer.length < offset + maskLen + payloadLen) return

      const maskKey = masked ? buffer.subarray(offset, offset + 4) : null
      offset += maskLen
      const payload = Buffer.from(buffer.subarray(offset, offset + payloadLen))
      buffer = buffer.subarray(offset + payloadLen)

      if (maskKey) {
        for (let i = 0; i < payload.length; i++) {
          payload[i] ^= maskKey[i & 3]
        }
      }

      // Control frames (ping, pong, close)
      if (opcode === 0x8) {
        if (socket.writable && !socket.destroyed) {
          socket.write(encodeWsFrame(0x8, payload.subarray(0, 2)))
        }
        socket.end()
        return
      }
      if (opcode === 0x9) {
        if (socket.writable && !socket.destroyed) {
          socket.write(encodeWsFrame(0xA, payload))
        }
        continue
      }
      if (opcode === 0xA) {
        continue
      }

      if (opcode !== 0x0) {
        if (fin) {
          if (opcode === 0x1) onMessage(payload.toString('utf8'))
        } else {
          fragOpcode = opcode
          fragChunks = [payload]
        }
      } else if (fragOpcode !== null) {
        fragChunks.push(payload)
        if (fin) {
          const full = Buffer.concat(fragChunks)
          const doneOpcode = fragOpcode
          fragOpcode = null
          fragChunks = []
          if (doneOpcode === 0x1) onMessage(full.toString('utf8'))
        }
      }
    }
  })

  socket.on('close', onClose)
  socket.on('error', onClose)
}

// ---------------------------------------------------------------------------
// Bridge State (Server mode or HTTP Proxy mode if port is already bound)
// ---------------------------------------------------------------------------

const connectedTabs = new Map()
const pendingRpc = new Map()
let isBridgeOwner = false
let reqCounter = 0

function pickActiveTab() {
  if (connectedTabs.size === 0) return null
  const tabs = Array.from(connectedTabs.values())
  tabs.sort((a, b) => {
    const aVis = a.visibilityState === 'visible' ? 1 : 0
    const bVis = b.visibilityState === 'visible' ? 1 : 0
    if (aVis !== bVis) return bVis - aVis
    return b.lastSeenAt - a.lastSeenAt
  })
  return tabs[0] ?? null
}

function sendRpcToActiveTab(method, params = {}) {
  const tab = pickActiveTab()
  if (!tab) {
    return Promise.reject(
      new Error(
        `No Figuma browser tab is connected to ws://${HOST}:${PORT}. Start Figuma (npm run dev) and open it in your browser, then retry.`
      )
    )
  }

  const id = `rpc-${++reqCounter}-${Date.now().toString(36)}`
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pendingRpc.delete(id)
      reject(new Error(`Timed out waiting for Figuma browser tab on "${method}".`))
    }, RPC_TIMEOUT_MS)

    pendingRpc.set(id, { resolve, reject, timer, tabId: tab.id })
    const ok = sendWsText(
      tab.socket,
      JSON.stringify({ type: 'request', id, method, params })
    )
    if (!ok) {
      clearTimeout(timer)
      pendingRpc.delete(id)
      reject(new Error('Failed to send command to Figuma browser tab.'))
    }
  })
}

function proxyRpcToExistingBridge(method, params = {}) {
  return new Promise((resolve, reject) => {
    const body = JSON.stringify({ method, params })
    const req = http.request(
      {
        hostname: HOST,
        port: PORT,
        path: '/rpc',
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(body),
        },
        timeout: RPC_TIMEOUT_MS,
      },
      (res) => {
        const chunks = []
        res.on('data', (c) => chunks.push(c))
        res.on('end', () => {
          try {
            const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'))
            if (parsed.error) {
              reject(new Error(parsed.error))
            } else {
              resolve(parsed.result)
            }
          } catch (err) {
            reject(err instanceof Error ? err : new Error(String(err)))
          }
        })
      }
    )
    req.on('timeout', () => {
      req.destroy(new Error(`Timed out proxying "${method}" to existing Figuma bridge.`))
    })
    req.on('error', (err) => reject(err))
    req.write(body)
    req.end()
  })
}

function callBrowser(method, params = {}) {
  if (isBridgeOwner) {
    return sendRpcToActiveTab(method, params)
  }
  return proxyRpcToExistingBridge(method, params)
}

function startBridgeServer() {
  const server = http.createServer((req, res) => {
    if (req.method === 'GET' && req.url === '/health') {
      const tabs = Array.from(connectedTabs.values()).map((t) => ({
        tabId: t.tabId,
        title: t.title,
        url: t.url,
        visibilityState: t.visibilityState,
        lastSeenAt: t.lastSeenAt,
      }))
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ ok: true, host: HOST, port: PORT, connectedTabs: tabs }))
      return
    }

    if (req.method === 'POST' && req.url === '/rpc') {
      const chunks = []
      req.on('data', (c) => chunks.push(c))
      req.on('end', async () => {
        try {
          const payload = JSON.parse(Buffer.concat(chunks).toString('utf8'))
          const result = await sendRpcToActiveTab(payload.method, payload.params || {})
          res.writeHead(200, { 'Content-Type': 'application/json' })
          res.end(JSON.stringify({ result }))
        } catch (err) {
          res.writeHead(500, { 'Content-Type': 'application/json' })
          res.end(JSON.stringify({ error: err instanceof Error ? err.message : String(err) }))
        }
      })
      return
    }

    res.writeHead(404, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ error: 'Not found' }))
  })

  server.on('upgrade', (req, socket) => {
    const upgrade = String(req.headers.upgrade || '').toLowerCase()
    const key = req.headers['sec-websocket-key']
    if (upgrade !== 'websocket' || typeof key !== 'string') {
      socket.destroy()
      return
    }

    const accept = crypto.createHash('sha1').update(key + WS_GUID).digest('base64')
    socket.write(
      [
        'HTTP/1.1 101 Switching Protocols',
        'Upgrade: websocket',
        'Connection: Upgrade',
        `Sec-WebSocket-Accept: ${accept}`,
        '\r\n',
      ].join('\r\n')
    )

    const connId = `conn-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
    const tabState = {
      id: connId,
      socket,
      tabId: connId,
      title: 'KarMa',
      url: '',
      visibilityState: 'visible',
      lastSeenAt: Date.now(),
    }
    connectedTabs.set(connId, tabState)
    log(`Browser tab connected (${connId}). Active tabs: ${connectedTabs.size}`)

    attachWsDecoder(
      socket,
      (rawText) => {
        tabState.lastSeenAt = Date.now()
        let msg
        try {
          msg = JSON.parse(rawText)
        } catch {
          return
        }
        if (msg?.type === 'hello') {
          if (typeof msg.tabId === 'string') tabState.tabId = msg.tabId
          if (typeof msg.title === 'string') tabState.title = msg.title
          if (typeof msg.url === 'string') tabState.url = msg.url
          if (typeof msg.visibilityState === 'string') {
            tabState.visibilityState = msg.visibilityState
          }
          return
        }
        if (msg?.type === 'response' && typeof msg.id === 'string') {
          const pending = pendingRpc.get(msg.id)
          if (!pending) return
          pendingRpc.delete(msg.id)
          clearTimeout(pending.timer)
          if (msg.error) {
            pending.reject(new Error(String(msg.error)))
          } else {
            pending.resolve(msg.result)
          }
        }
      },
      () => {
        connectedTabs.delete(connId)
        for (const [id, pending] of pendingRpc.entries()) {
          if (pending.tabId === connId) {
            clearTimeout(pending.timer)
            pendingRpc.delete(id)
            pending.reject(new Error('Figuma browser tab disconnected during request.'))
          }
        }
        log(`Browser tab disconnected (${connId}). Active tabs: ${connectedTabs.size}`)
      }
    )
  })

  const pingInterval = setInterval(() => {
    for (const tab of connectedTabs.values()) {
      if (tab.socket.writable && !tab.socket.destroyed) {
        tab.socket.write(encodeWsFrame(0x9))
      }
    }
  }, 20_000)
  pingInterval.unref()

  server.on('error', (err) => {
    if (err && err.code === 'EADDRINUSE') {
      isBridgeOwner = false
      log(`Port ${PORT} already bound; running in HTTP proxy mode against http://${HOST}:${PORT}.`)
      return
    }
    log(`Bridge server error: ${err?.message || err}`)
  })

  server.listen(PORT, HOST, () => {
    isBridgeOwner = true
    log(`WebSocket/HTTP bridge listening on ws://${HOST}:${PORT}`)
  })

  return server
}

// ---------------------------------------------------------------------------
// MCP Tool Definitions
// ---------------------------------------------------------------------------

const GRADIENT_SCHEMA = {
  type: 'object',
  properties: {
    type: { type: 'string', enum: ['linear', 'radial'] },
    angle: { type: 'number', description: 'Gradient angle in degrees (0-360)' },
    stops: {
      type: 'array',
      minItems: 2,
      items: {
        type: 'object',
        properties: {
          position: { type: 'number', description: 'Stop position 0-100' },
          color: { type: 'string', description: 'Hex color e.g. #4F46E5' },
          opacity: { type: 'number', description: '0-100' },
        },
        required: ['position', 'color'],
      },
    },
  },
  required: ['type', 'stops'],
}

const ELEMENT_SCHEMA = {
  type: 'object',
  properties: {
    kind: {
      type: 'string',
      enum: [
        'rect',
        'ellipse',
        'triangle',
        'diamond',
        'star',
        'hexagon',
        'arrow-right',
        'line',
        'arrow',
        'text',
        'svg',
      ],
    },
    name: { type: 'string', description: 'Descriptive layer name e.g. "Navbar / Background"' },
    x: { type: 'number' },
    y: { type: 'number' },
    w: { type: 'number' },
    h: { type: 'number' },
    endX: { type: 'number', description: 'End X for line or arrow' },
    endY: { type: 'number', description: 'End Y for line or arrow' },
    rotation: { type: 'number', description: 'Rotation in degrees' },
    fillColor: { type: 'string', description: 'Hex color e.g. #FFFFFF' },
    fillOpacity: { type: 'number', description: '0-100' },
    fillGradient: GRADIENT_SCHEMA,
    strokeColor: { type: 'string' },
    strokeOpacity: { type: 'number', description: '0-100' },
    strokeWidth: { type: 'number' },
    strokeStyle: { type: 'string', enum: ['solid', 'dashed', 'dotted'] },
    strokePosition: { type: 'string', enum: ['inside', 'center', 'outside'] },
    strokeGradient: GRADIENT_SCHEMA,
    cornerRadius: { type: 'number' },
    cornerRadiusTopLeft: { type: 'number' },
    cornerRadiusTopRight: { type: 'number' },
    cornerRadiusBottomRight: { type: 'number' },
    cornerRadiusBottomLeft: { type: 'number' },
    opacity: { type: 'number', description: 'Shape opacity 0 to 1' },
    text: { type: 'string', description: 'Text content for text/geo shapes' },
    fontFamily: { type: 'string' },
    fontSize: { type: 'number' },
    fontWeight: { type: 'number' },
    lineHeight: { type: 'number' },
    letterSpacing: { type: 'number' },
    textCase: { type: 'string', enum: ['none', 'uppercase', 'lowercase', 'capitalize'] },
    textAlign: { type: 'string', enum: ['start', 'middle', 'end'] },
    textVerticalAlign: { type: 'string', enum: ['start', 'middle', 'end'] },
    color: { type: 'string', description: 'Text hex color' },
    svg: { type: 'string', description: 'Raw <svg ...>...</svg> markup when kind="svg"' },
  },
  required: ['kind', 'name', 'x', 'y', 'w', 'h'],
}

const TOOLS = [
  {
    name: 'figuma_status',
    description:
      'Check whether the Figuma browser app is connected to the local MCP bridge and get the active page and shape count.',
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },
  {
    name: 'figuma_get_canvas_context',
    description:
      'Inspect the current Figuma canvas: active page, all pages, frames/screens with IDs & bounds, layer summaries, design tokens, current selection, open comments, and recommended placement coordinates.',
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },
  {
    name: 'figuma_get_canvas_screenshot',
    description:
      'Capture a PNG screenshot of a specific frame, specific shape IDs, the current selection, or the current page so you can visually inspect your design.',
    inputSchema: {
      type: 'object',
      properties: {
        frameId: { type: 'string', description: 'Optional frame ID to capture' },
        shapeIds: {
          type: 'array',
          items: { type: 'string' },
          description: 'Optional list of shape IDs to capture',
        },
        scale: {
          type: 'number',
          description: 'Export scale between 0.2 and 2.0 (default 0.75)',
        },
        padding: {
          type: 'number',
          description: 'Padding around capture in px (default 16)',
        },
      },
    },
  },
  {
    name: 'figuma_get_shape_details',
    description:
      'Get exact properties, coordinates, Figuma style metadata, and child IDs for specific shape IDs (or the current selection).',
    inputSchema: {
      type: 'object',
      properties: {
        shapeIds: {
          type: 'array',
          items: { type: 'string' },
          description: 'Shape IDs to inspect (defaults to currently selected shapes)',
        },
        includeChildren: { type: 'boolean', description: 'Include child shape IDs (default true)' },
      },
    },
  },
  {
    name: 'figuma_create_frame',
    description:
      'Create a new screen/artboard frame on the active page. Omit x and y to auto-place cleanly beside existing frames.',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Frame name e.g. "Dashboard / Desktop"' },
        w: { type: 'number', description: 'Width (120-4096, default 1280)' },
        h: { type: 'number', description: 'Height (120-4096, default 800)' },
        x: { type: 'number', description: 'Optional explicit X coordinate' },
        y: { type: 'number', description: 'Optional explicit Y coordinate' },
        fillColor: { type: 'string', description: 'Hex background color e.g. #0F172A' },
        fillGradient: GRADIENT_SCHEMA,
        cornerRadius: { type: 'number', description: 'Corner radius (0-200)' },
      },
    },
  },
  {
    name: 'figuma_create_elements',
    description:
      'Create UI elements (shapes, text, lines, arrows, SVGs) inside a frame (targetFrameId), inside a container/card (targetContainerId), or standalone on the page. For large UIs, call this in clean batches of 10-20 elements per call.',
    inputSchema: {
      type: 'object',
      properties: {
        targetFrameId: {
          type: 'string',
          description: 'Frame ID or exact frame name to place elements inside (coordinates relative to frame 0,0)',
        },
        targetContainerId: {
          type: 'string',
          description: 'Card/group/geo container ID to place elements inside',
        },
        replaceExisting: {
          type: 'boolean',
          description: 'If true, clears existing children inside targetFrameId before adding',
        },
        placement: {
          type: 'string',
          enum: ['auto', 'viewport_center', 'next_to_existing'],
          description: 'Placement mode when adding standalone elements directly on the page',
        },
        elements: {
          type: 'array',
          minItems: 1,
          items: ELEMENT_SCHEMA,
        },
      },
      required: ['elements'],
    },
  },
  {
    name: 'figuma_update_shapes',
    description:
      'Update position, size, colors, gradients, strokes, corner radii, typography, opacity, visibility, or lock state on specific shape IDs or the current selection.',
    inputSchema: {
      type: 'object',
      properties: {
        targetIds: {
          type: 'array',
          items: { type: 'string' },
          description: 'Shape IDs to update (omit to update current selection)',
        },
        name: { type: 'string' },
        x: { type: 'number' },
        y: { type: 'number' },
        w: { type: 'number' },
        h: { type: 'number' },
        rotation: { type: 'number' },
        opacity: { type: 'number' },
        fillColor: { type: 'string' },
        fillOpacity: { type: 'number' },
        fillGradient: GRADIENT_SCHEMA,
        strokeColor: { type: 'string' },
        strokeOpacity: { type: 'number' },
        strokeWidth: { type: 'number' },
        strokeStyle: { type: 'string', enum: ['solid', 'dashed', 'dotted'] },
        strokePosition: { type: 'string', enum: ['inside', 'center', 'outside'] },
        strokeGradient: GRADIENT_SCHEMA,
        cornerRadius: { type: 'number' },
        cornerRadiusTopLeft: { type: 'number' },
        cornerRadiusTopRight: { type: 'number' },
        cornerRadiusBottomRight: { type: 'number' },
        cornerRadiusBottomLeft: { type: 'number' },
        isLocked: { type: 'boolean' },
        hidden: { type: 'boolean' },
        text: { type: 'string' },
        fontFamily: { type: 'string' },
        fontSize: { type: 'number' },
        fontWeight: { type: 'number' },
        lineHeight: { type: 'number' },
        letterSpacing: { type: 'number' },
        textCase: { type: 'string', enum: ['none', 'uppercase', 'lowercase', 'capitalize'] },
        textVerticalAlign: { type: 'string', enum: ['start', 'middle', 'end'] },
        color: { type: 'string' },
      },
    },
  },
  {
    name: 'figuma_delete_shapes',
    description: 'Delete specific shape IDs or the currently selected shapes.',
    inputSchema: {
      type: 'object',
      properties: {
        shapeIds: {
          type: 'array',
          items: { type: 'string' },
          description: 'Shape IDs to delete (omit to delete current selection)',
        },
      },
    },
  },
  {
    name: 'figuma_arrange_container',
    description:
      'Apply auto-layout stacking (vertical or horizontal) with padding, gap, alignment, and optional hugContent inside a frame or group.',
    inputSchema: {
      type: 'object',
      properties: {
        containerId: { type: 'string', description: 'Frame or group ID (defaults to selection)' },
        direction: { type: 'string', enum: ['vertical', 'horizontal'] },
        padding: { type: 'number' },
        gap: { type: 'number' },
        align: { type: 'string', enum: ['start', 'center', 'end'] },
        hugContent: { type: 'boolean' },
      },
      required: ['direction'],
    },
  },
  {
    name: 'figuma_layout_and_order',
    description:
      'Perform selection, alignment, distribution, z-order, grouping, duplication, or viewport zoom operations.',
    inputSchema: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: [
            'align',
            'reorder',
            'select',
            'zoom_to',
            'group',
            'ungroup',
            'duplicate',
          ],
        },
        operation: {
          type: 'string',
          enum: [
            'left',
            'center-horizontal',
            'right',
            'top',
            'center-vertical',
            'bottom',
            'distribute-horizontal',
            'distribute-vertical',
          ],
          description: 'Required when action="align"',
        },
        order: {
          type: 'string',
          enum: ['front', 'back'],
          description: 'Required when action="reorder"',
        },
        shapeIds: {
          type: 'array',
          items: { type: 'string' },
          description: 'Optional target shape IDs for select or zoom_to',
        },
      },
      required: ['action'],
    },
  },
  {
    name: 'figuma_manage_pages',
    description: 'Create, switch, rename pages, or set the active page background color.',
    inputSchema: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['create_page', 'switch_page', 'rename_page', 'set_page_background'],
        },
        name: { type: 'string', description: 'Page name for create_page or rename_page' },
        pageId: { type: 'string', description: 'Page ID for switch_page or rename_page' },
        pageName: { type: 'string', description: 'Page name for switch_page' },
        switchTo: { type: 'boolean', description: 'Switch to created page (default true)' },
        color: { type: 'string', description: 'Hex color for set_page_background' },
        opacity: { type: 'number', description: '0-100 for set_page_background' },
      },
      required: ['action'],
    },
  },
  {
    name: 'figuma_add_comment',
    description: 'Add a review comment pin on the active page or attached to a specific shape.',
    inputSchema: {
      type: 'object',
      properties: {
        text: { type: 'string' },
        targetShapeId: { type: 'string' },
        relX: { type: 'number' },
        relY: { type: 'number' },
      },
      required: ['text'],
    },
  },
  {
    name: 'figuma_run_actions',
    description:
      'Execute an ordered batch of raw KarMa/Figuma actions (create_frame, create_elements, update_selected, arrange_container, align_selected, reorder_selected, select_shapes, zoom_to, group_selected, ungroup_selected, duplicate_selected, delete_selected, set_page_background, create_page, switch_page, rename_page, add_comment) in a single atomic transaction.',
    inputSchema: {
      type: 'object',
      properties: {
        actions: {
          type: 'array',
          minItems: 1,
          items: { type: 'object' },
        },
      },
      required: ['actions'],
    },
  },
]

async function handleToolCall(name, args = {}) {
  switch (name) {
    case 'figuma_status': {
      if (isBridgeOwner && connectedTabs.size === 0) {
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                {
                  connected: false,
                  bridgeUrl: `ws://${HOST}:${PORT}`,
                  message:
                    'MCP bridge is listening, but no Figuma browser tab is connected yet. Open Figuma (npm run dev) in your browser.',
                },
                null,
                2
              ),
            },
          ],
        }
      }
      const status = await callBrowser('ping')
      return {
        content: [{ type: 'text', text: JSON.stringify({ connected: true, ...status }, null, 2) }],
      }
    }

    case 'figuma_get_canvas_context': {
      const result = await callBrowser('get_canvas_context')
      return {
        content: [{ type: 'text', text: result.context || JSON.stringify(result, null, 2) }],
      }
    }

    case 'figuma_get_canvas_screenshot': {
      const shot = await callBrowser('get_canvas_screenshot', args)
      if (shot.empty) {
        return {
          content: [{ type: 'text', text: shot.message || 'Canvas is empty.' }],
        }
      }
      return {
        content: [
          {
            type: 'text',
            text: `Captured ${shot.capturedShapeCount} shape(s) (${shot.width}x${shot.height}px).`,
          },
          {
            type: 'image',
            data: shot.data,
            mimeType: shot.mimeType || 'image/png',
          },
        ],
      }
    }

    case 'figuma_get_shape_details': {
      const details = await callBrowser('get_shape_details', args)
      return {
        content: [{ type: 'text', text: JSON.stringify(details, null, 2) }],
      }
    }

    case 'figuma_create_frame': {
      const res = await callBrowser('execute_actions', {
        actions: [{ type: 'create_frame', ...args }],
      })
      return {
        content: [
          {
            type: 'text',
            text: `Created frame (selectedIds: ${JSON.stringify(res.selectedIds)}).\n\n${res.context}`,
          },
        ],
      }
    }

    case 'figuma_create_elements': {
      const res = await callBrowser('execute_actions', {
        actions: [{ type: 'create_elements', ...args }],
      })
      return {
        content: [
          {
            type: 'text',
            text: `Applied ${res.appliedCount} element(s).\n\n${res.context}`,
          },
        ],
      }
    }

    case 'figuma_update_shapes': {
      const res = await callBrowser('execute_actions', {
        actions: [{ type: 'update_selected', ...args }],
      })
      return {
        content: [
          {
            type: 'text',
            text: `Updated ${res.appliedCount} shape(s).\n\n${res.context}`,
          },
        ],
      }
    }

    case 'figuma_delete_shapes': {
      const res = await callBrowser('execute_actions', {
        actions: [{ type: 'delete_selected', shapeIds: args.shapeIds }],
      })
      return {
        content: [
          {
            type: 'text',
            text: `Deleted ${res.appliedCount} shape(s).\n\n${res.context}`,
          },
        ],
      }
    }

    case 'figuma_arrange_container': {
      const res = await callBrowser('execute_actions', {
        actions: [{ type: 'arrange_container', ...args }],
      })
      return {
        content: [
          {
            type: 'text',
            text: `Arranged container (${res.appliedCount} update(s)).\n\n${res.context}`,
          },
        ],
      }
    }

    case 'figuma_layout_and_order': {
      const actionMap = {
        align: { type: 'align_selected', operation: args.operation },
        reorder: { type: 'reorder_selected', order: args.order },
        select: { type: 'select_shapes', shapeIds: args.shapeIds || [] },
        zoom_to: { type: 'zoom_to', shapeIds: args.shapeIds },
        group: { type: 'group_selected' },
        ungroup: { type: 'ungroup_selected' },
        duplicate: { type: 'duplicate_selected' },
      }
      const mapped = actionMap[args.action]
      if (!mapped) throw new Error(`Unsupported layout action: ${args.action}`)
      const res = await callBrowser('execute_actions', { actions: [mapped] })
      return {
        content: [
          {
            type: 'text',
            text: `Executed ${args.action} (applied: ${res.appliedCount}).\n\n${res.context}`,
          },
        ],
      }
    }

    case 'figuma_manage_pages': {
      const mapped =
        args.action === 'set_page_background'
          ? { type: 'set_page_background', color: args.color, opacity: args.opacity }
          : args.action === 'create_page'
            ? { type: 'create_page', name: args.name, switchTo: args.switchTo }
            : args.action === 'switch_page'
              ? { type: 'switch_page', pageId: args.pageId, pageName: args.pageName }
              : { type: 'rename_page', pageId: args.pageId, name: args.name }
      const res = await callBrowser('execute_actions', { actions: [mapped] })
      return {
        content: [
          {
            type: 'text',
            text: `Executed ${args.action} (active page: "${res.pageName}").\n\n${res.context}`,
          },
        ],
      }
    }

    case 'figuma_add_comment': {
      const res = await callBrowser('execute_actions', {
        actions: [{ type: 'add_comment', ...args }],
      })
      return {
        content: [
          {
            type: 'text',
            text: `Added comment (applied: ${res.appliedCount}).`,
          },
        ],
      }
    }

    case 'figuma_run_actions': {
      const res = await callBrowser('execute_actions', { actions: args.actions || [] })
      return {
        content: [
          {
            type: 'text',
            text: `Executed batch (${res.appliedCount} item(s) applied).\n\n${res.context}`,
          },
        ],
      }
    }

    default:
      throw new Error(`Unknown tool: ${name}`)
  }
}

// ---------------------------------------------------------------------------
// MCP Stdio JSON-RPC 2.0 Loop
// ---------------------------------------------------------------------------

function writeRpcMessage(msg) {
  process.stdout.write(`${JSON.stringify(msg)}\n`)
}

async function handleJsonRpcLine(line) {
  const trimmed = line.trim()
  if (!trimmed) return

  let msg
  try {
    msg = JSON.parse(trimmed)
  } catch {
    return
  }

  const hasId = msg && Object.prototype.hasOwnProperty.call(msg, 'id') && msg.id !== null
  const id = msg?.id
  const method = msg?.method

  // Notifications have no id
  if (!hasId) {
    return
  }

  try {
    if (method === 'initialize') {
      const clientProto = msg.params?.protocolVersion
      const protocolVersion = SUPPORTED_PROTOCOL_VERSIONS.has(clientProto)
        ? clientProto
        : '2024-11-05'
      writeRpcMessage({
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion,
          capabilities: {
            tools: { listChanged: false },
          },
          serverInfo: {
            name: 'figuma-mcp',
            version: '1.0.0',
          },
        },
      })
      return
    }

    if (method === 'ping') {
      writeRpcMessage({ jsonrpc: '2.0', id, result: {} })
      return
    }

    if (method === 'tools/list') {
      writeRpcMessage({
        jsonrpc: '2.0',
        id,
        result: { tools: TOOLS },
      })
      return
    }

    if (method === 'tools/call') {
      const toolName = msg.params?.name
      const toolArgs = msg.params?.arguments || {}
      try {
        const result = await handleToolCall(toolName, toolArgs)
        writeRpcMessage({ jsonrpc: '2.0', id, result })
      } catch (err) {
        writeRpcMessage({
          jsonrpc: '2.0',
          id,
          result: {
            content: [
              {
                type: 'text',
                text: err instanceof Error ? err.message : String(err),
              },
            ],
            isError: true,
          },
        })
      }
      return
    }

    writeRpcMessage({
      jsonrpc: '2.0',
      id,
      error: {
        code: -32601,
        message: `Method not found: ${method}`,
      },
    })
  } catch (err) {
    writeRpcMessage({
      jsonrpc: '2.0',
      id,
      error: {
        code: -32603,
        message: err instanceof Error ? err.message : String(err),
      },
    })
  }
}

const bridgeServer = startBridgeServer()

const rl = readline.createInterface({
  input: process.stdin,
  crlfDelay: Infinity,
})

rl.on('line', (line) => {
  void handleJsonRpcLine(line)
})

rl.on('close', () => {
  bridgeServer.close()
  process.exit(0)
})
