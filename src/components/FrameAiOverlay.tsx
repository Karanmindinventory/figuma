import { useCallback, useEffect, useRef, useState } from 'react'
import { useEditor, useValue, type TLFrameShape } from 'tldraw'
import { SparklesIcon } from '../svg/element'
import {
  appendFrameAiInteractionToChat,
  applyAiDesignToFrame,
  generateFrameUiWithGemini,
} from '../utils/geminiAi'
import './FrameAiOverlay.css'

const PROMPT_PRESETS = [
  { label: 'Login Screen', prompt: 'Clean modern login screen with logo, email & password inputs, forgot password link, primary Sign In button, and Google sign-in button' },
  { label: 'SaaS Dashboard', prompt: 'Analytics dashboard with left sidebar navigation, top header with search bar, 3 KPI metric cards, and a recent activity table' },
  { label: 'Pricing Cards', prompt: 'SaaS pricing section with 3 tiers (Starter, Pro highlighted, Enterprise), feature checkmarks, and CTA buttons' },
  { label: 'Mobile Profile', prompt: 'Mobile user profile screen with avatar, bio, follower stats, quick action pills, and settings list rows' },
]

function CloseSvgIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M18 6 6 18" />
      <path d="m6 6 12 12" />
    </svg>
  )
}

function SendSvgIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M5 12h14" />
      <path d="m12 5 7 7-7 7" />
    </svg>
  )
}

function SpinnerSvgIcon() {
  return (
    <svg className="figuma-frame-ai-spinner" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
      <path d="M21 12a9 9 0 1 1-6.219-8.56" />
    </svg>
  )
}

export function FrameAiOverlay() {
  const editor = useEditor()
  const [expanded, setExpanded] = useState(false)
  const [prompt, setPrompt] = useState('')
  const [mode, setMode] = useState<'replace' | 'add'>('replace')
  const [isGenerating, setIsGenerating] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [successMsg, setSuccessMsg] = useState<string | null>(null)

  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const abortRef = useRef<AbortController | null>(null)

  const syncTextareaHeight = useCallback(() => {
    const el = textareaRef.current
    if (!el) return
    el.style.height = 'auto'
    const nextHeight = Math.min(el.scrollHeight, 108)
    el.style.height = `${Math.max(36, nextHeight)}px`
    el.style.overflowY = el.scrollHeight > 108 ? 'auto' : 'hidden'
  }, [])

  const selectedFrameState = useValue(
    'selected-frame-ai-anchor',
    () => {
      if (editor.inputs.isDragging || editor.getEditingShapeId()) return null
      const selected = editor.getSelectedShapes()
      if (selected.length !== 1 || selected[0].type !== 'frame') return null
      const frame = selected[0] as TLFrameShape
      const bounds = editor.getShapePageBounds(frame.id)
      if (!bounds) return null
      const topCenter = editor.pageToViewport({ x: bounds.midX, y: bounds.minY })
      const childCount = editor.getSortedChildIdsForParent(frame.id).length
      return {
        frameId: frame.id,
        w: Math.round(frame.props.w),
        h: Math.round(frame.props.h),
        childCount,
        screenX: topCenter.x,
        screenY: topCenter.y,
      }
    },
    [editor]
  )

  const frameId = selectedFrameState?.frameId ?? null

  useEffect(() => {
    return () => {
      abortRef.current?.abort()
      abortRef.current = null
    }
  }, [frameId])

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const isK = e.code === 'KeyK' || e.key.toLowerCase() === 'k'
      if (!isK) return

      const isAltK = e.altKey && !e.ctrlKey && !e.metaKey
      const isModK = (e.metaKey || e.ctrlKey) && !e.altKey
      if (!isAltK && !isModK) return

      if (editor.getEditingShapeId() !== null) return

      const selected = editor.getSelectedShapes()
      if (selected.length === 1 && selected[0].type === 'frame') {
        e.preventDefault()
        e.stopPropagation()
        setExpanded(true)
        window.setTimeout(() => textareaRef.current?.focus(), 20)
        return
      }

      if (isAltK) {
        e.preventDefault()
        e.stopPropagation()
        window.dispatchEvent(new CustomEvent('figuma:open-ai-chat'))
      }
    }
    const handleOpenEvent = () => {
      setExpanded(true)
      window.setTimeout(() => textareaRef.current?.focus(), 30)
    }
    window.addEventListener('keydown', handleKeyDown, { capture: true })
    window.addEventListener('figuma:open-frame-ai', handleOpenEvent)
    return () => {
      window.removeEventListener('keydown', handleKeyDown, { capture: true })
      window.removeEventListener('figuma:open-frame-ai', handleOpenEvent)
    }
  }, [editor])

  useEffect(() => {
    if (expanded) {
      textareaRef.current?.focus()
    }
  }, [expanded])

  const handleGenerate = useCallback(async () => {
    if (!selectedFrameState) return
    const trimmedPrompt = prompt.trim()
    if (!trimmedPrompt) return

    const frame = editor.getShape<TLFrameShape>(selectedFrameState.frameId)
    if (!frame || frame.type !== 'frame') return

    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller

    setIsGenerating(true)
    setErrorMsg(null)
    setSuccessMsg(null)

    try {
      const design = await generateFrameUiWithGemini({
        prompt: trimmedPrompt,
        frame,
        editor,
        mode,
        signal: controller.signal,
      })
      if (controller.signal.aborted) return

      const count = applyAiDesignToFrame(editor, frame.id, design, mode)
      if (count === 0) {
        setErrorMsg('No valid UI elements were generated. Try a more specific description.')
      } else {
        const frameLabel = design.frameName || frame.props.name || 'Frame'
        const summaryText = `Generated ${count} layer${count === 1 ? '' : 's'} inside "${frameLabel}".`
        setSuccessMsg(summaryText)
        appendFrameAiInteractionToChat({
          frameName: frameLabel,
          frameW: selectedFrameState.w,
          frameH: selectedFrameState.h,
          prompt: trimmedPrompt,
          replyText: summaryText,
          appliedCount: count,
        })
      }
    } catch (err) {
      if (controller.signal.aborted) return
      setErrorMsg(err instanceof Error ? err.message : 'Failed to generate UI.')
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null
        setIsGenerating(false)
      }
    }
  }, [editor, mode, prompt, selectedFrameState])

  const handleCancel = useCallback(() => {
    abortRef.current?.abort()
    abortRef.current = null
    setIsGenerating(false)
  }, [])

  if (!selectedFrameState) return null

  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280
  const halfWidth = expanded ? 240 : 120
  const clampedX = Math.max(halfWidth, Math.min(vw - halfWidth, selectedFrameState.screenX))
  const clampedY = Math.max(expanded ? 190 : 54, selectedFrameState.screenY - 12)

  return (
    <div
      className="figuma-frame-ai-anchor"
      style={{ left: clampedX, top: clampedY }}
      onPointerDown={(e) => e.stopPropagation()}
      onPointerUp={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
    >
      {!expanded ? (
        <button
          type="button"
          className="figuma-frame-ai-pill"
          onClick={() => setExpanded(true)}
          title="Generate UI inside this frame with KarMa AI (Alt+K)"
        >
          <span className="figuma-frame-ai-pill-icon">
            <SparklesIcon size={14} />
          </span>
          <span>Generate UI</span>
          <span className="figuma-frame-ai-pill-kbd">Alt+K</span>
        </button>
      ) : (
        <div className="figuma-frame-ai-card">
          <div className="figuma-frame-ai-header">
            <div className="figuma-frame-ai-title">
              <SparklesIcon size={14} />
              <span>KarMa AI</span>
              <span className="figuma-frame-ai-dims">
                {selectedFrameState.w}×{selectedFrameState.h}
              </span>
            </div>
            <div className="figuma-frame-ai-header-actions">
              <button
                type="button"
                className="figuma-frame-ai-icon-btn"
                onClick={() => {
                  handleCancel()
                  setExpanded(false)
                }}
                title="Collapse (Esc)"
                aria-label="Close AI Bar"
              >
                <CloseSvgIcon />
              </button>
            </div>
          </div>

          <div className="figuma-frame-ai-input-row">
            <textarea
              ref={textareaRef}
              className="figuma-frame-ai-textarea"
              rows={2}
              value={prompt}
              disabled={isGenerating}
              placeholder="Describe the UI you want inside this frame..."
              onChange={(e) => {
                setPrompt(e.target.value)
                syncTextareaHeight()
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.preventDefault()
                  handleCancel()
                  setExpanded(false)
                  return
                }
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault()
                  void handleGenerate()
                }
              }}
            />
            {isGenerating ? (
              <button
                type="button"
                className="figuma-frame-ai-submit is-cancel"
                onClick={handleCancel}
              >
                <SpinnerSvgIcon />
                <span>Stop</span>
              </button>
            ) : (
              <button
                type="button"
                className="figuma-frame-ai-submit"
                disabled={!prompt.trim()}
                onClick={() => void handleGenerate()}
              >
                <span>Generate</span>
                <SendSvgIcon />
              </button>
            )}
          </div>

          <div className="figuma-frame-ai-footer">
            <div className="figuma-frame-ai-chips">
              {PROMPT_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  className="figuma-frame-ai-chip"
                  disabled={isGenerating}
                  onClick={() => {
                    setPrompt(preset.prompt)
                    textareaRef.current?.focus()
                  }}
                >
                  {preset.label}
                </button>
              ))}
            </div>
            {selectedFrameState.childCount > 0 && (
              <div className="figuma-frame-ai-mode-group" title="How to apply generated UI">
                <button
                  type="button"
                  className={`figuma-frame-ai-mode-btn ${mode === 'replace' ? 'is-active' : ''}`}
                  onClick={() => setMode('replace')}
                >
                  Replace
                </button>
                <button
                  type="button"
                  className={`figuma-frame-ai-mode-btn ${mode === 'add' ? 'is-active' : ''}`}
                  onClick={() => setMode('add')}
                >
                  Add
                </button>
              </div>
            )}
          </div>

          {errorMsg && <div className="figuma-frame-ai-status is-error">{errorMsg}</div>}
          {successMsg && !errorMsg && (
            <div className="figuma-frame-ai-status is-success">{successMsg}</div>
          )}
        </div>
      )}
    </div>
  )
}
