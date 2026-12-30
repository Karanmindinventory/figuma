# Figuma Local MCP Server

Zero-dependency local MCP server (`stdio`) + WebSocket bridge (`ws://127.0.0.1:4789`) that lets Antigravity chat inspect and edit your live KarMa / Figuma canvas directly.

## Architecture

1. **Antigravity ↔ `mcp/figuma-mcp-server.mjs` (stdio JSON-RPC 2.0)**
   Exposes canvas inspection, screenshot capture, shape creation, styling, auto-layout, page management, and comment tools.
2. **`mcp/figuma-mcp-server.mjs` ↔ `src/utils/mcpBridge.ts` (WebSocket on `127.0.0.1:4789`)**
   When running `npm run dev`, the active Figuma browser tab connects to `ws://127.0.0.1:4789` and runs actions directly on the live `tldraw` `Editor`.

## Antigravity Config (`~/.gemini/config/mcp_config.json`)

```json
{
  "mcpServers": {
    "figuma": {
      "command": "node",
      "args": ["/home/mind/TheSourceFigma/Figuma/mcp/figuma-mcp-server.mjs"]
    }
  }
}
```

## Health Check

When active, `curl http://127.0.0.1:4789/health` reports the bridge status and connected browser tabs.

## Environment Variables

- `FIGUMA_MCP_PORT` (server) / `VITE_FIGUMA_MCP_PORT` (browser app): Override the default port `4789`.
- `VITE_ENABLE_MCP_BRIDGE=true`: Enable the browser bridge in production/preview builds (enabled automatically in `vite dev`).

