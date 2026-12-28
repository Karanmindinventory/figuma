# Figuma Canvas MCP Workflow

When designing or editing on the Figuma canvas via the `figuma` MCP server:

1. Call `figuma_status` or `figuma_get_canvas_context` first to verify the browser tab is connected and inspect existing frames, pages, tokens, and coordinates.
2. Create frames with `figuma_create_frame`, then populate them in clean batches of ~10–20 elements using `figuma_create_elements` (passing `targetFrameId` with coordinates relative to `(0, 0)` of the frame).
3. Avoid token-heavy repetitive shapes (like hundreds of individual dots); prefer a single compact `<svg>` pattern or clean grouped layers.
4. After building a screen or section, call `figuma_get_canvas_screenshot` to visually inspect alignment, spacing, and contrast, then refine with `figuma_update_shapes` or `figuma_arrange_container`.

