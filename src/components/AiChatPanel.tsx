import { useCallback, useEffect, useRef, useState } from 'react'
import { useEditor } from 'tldraw'
import { SparklesIcon } from '../svg/element'
import {
  chatWithGemini,
  createNewChatSession,
  getActiveChatId,
  loadChatSessions,
  saveChatSessions,
  setActiveChatId as persistActiveChatId,
  type AiChatImageAttachment,
  type AiChatMessage,
  type AiChatSession,
} from '../utils/geminiAi'
import { ChatMarkdown } from '../utils/chatMarkdown'
import './AiChatPanel.css'

const STARTER_PROMPTS = [
  'Create a rounded indigo card with a title and primary CTA button',
  'Design a modern mobile login screen in a new frame',
  'Suggest a SaaS color palette and typography scale',
]

function PlusSvgIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round">
      <path d="M12 5v14M5 12h14" />
    </svg>
  )
}

function TrashSvgIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 6h18" />
      <path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2" />
      <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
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

function StopSvgIcon() {
  return (
    <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor">
      <rect x="4" y="4" width="16" height="16" rx="2" />
    </svg>
  )
}

function CopySvgIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
      <rect x="9" y="9" width="13" height="13" rx="2" />
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
    </svg>
  )
}

function ImageSvgIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="3" width="18" height="18" rx="3" />
      <circle cx="8.5" cy="8.5" r="1.5" />
      <path d="m21 15-5-5L5 21" />
    </svg>
  )
}

function CloseSvgIcon() {
  return (
    <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
      <path d="M18 6 6 18M6 6l12 12" />
    </svg>
  )
}

const MAX_ATTACHED_IMAGES = 4
const MAX_IMAGE_DIM = 1600

async function readFileAsImageAttachment(file: File): Promise<AiChatImageAttachment> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '')
    reader.onerror = () => reject(new Error('Failed to read image file.'))
    reader.readAsDataURL(file)
  })

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image()
    el.onload = () => resolve(el)
    el.onerror = () => reject(new Error('Unsupported image format.'))
    el.src = dataUrl
  })

  const needsResize = img.width > MAX_IMAGE_DIM || img.height > MAX_IMAGE_DIM || file.size > 1_500_000
  if (!needsResize) {
    const [header, base64] = dataUrl.split(',')
    const mimeMatch = /^data:([^;]+);base64$/.exec(header ?? '')
    return {
      mimeType: mimeMatch?.[1] || file.type || 'image/png',
      data: base64 || '',
      name: file.name,
    }
  }

  const scale = Math.min(1, MAX_IMAGE_DIM / Math.max(img.width, img.height))
  const w = Math.max(1, Math.round(img.width * scale))
  const h = Math.max(1, Math.round(img.height * scale))
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    const [, base64] = dataUrl.split(',')
    return { mimeType: file.type || 'image/png', data: base64 || '', name: file.name }
  }
  ctx.drawImage(img, 0, 0, w, h)
  const outMime = file.type === 'image/jpeg' ? 'image/jpeg' : 'image/png'
  const resizedUrl = canvas.toDataURL(outMime, 0.9)
  const [, base64] = resizedUrl.split(',')
  return {
    mimeType: outMime,
    data: base64 || '',
    name: file.name,
  }
}

export function AiChatPanel() {
  const editor = useEditor()
  const [sessions, setSessions] = useState<AiChatSession[]>(() => loadChatSessions())
  const [activeChatId, setActiveChatId] = useState<string>(() =>
    getActiveChatId(loadChatSessions())
  )
  const [input, setInput] = useState('')
  const [attachedImages, setAttachedImages] = useState<AiChatImageAttachment[]>([])
  const [isSending, setIsSending] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null)

  const messagesEndRef = useRef<HTMLDivElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const abortRef = useRef<AbortController | null>(null)
  const [isTextareaScrollable, setIsTextareaScrollable] = useState(false)

  const syncTextareaHeight = useCallback(() => {
    const el = textareaRef.current
    if (!el) return
    el.style.height = 'auto'
    const maxHeight = 108
    const nextHeight = Math.min(el.scrollHeight, maxHeight)
    el.style.height = `${Math.max(30, nextHeight)}px`
    setIsTextareaScrollable(el.scrollHeight > maxHeight)
  }, [])

  const activeSession = sessions.find((s) => s.id === activeChatId) ?? sessions[0]

  useEffect(() => {
    saveChatSessions(sessions)
  }, [sessions])

  useEffect(() => {
    if (activeChatId) {
      persistActiveChatId(activeChatId)
    }
  }, [activeChatId])

  useEffect(() => {
    const syncFromFrameAi = () => {
      const nextSessions = loadChatSessions()
      setSessions(nextSessions)
      setActiveChatId(getActiveChatId(nextSessions))
    }
    window.addEventListener('figuma:ai-chats-updated', syncFromFrameAi)
    return () => window.removeEventListener('figuma:ai-chats-updated', syncFromFrameAi)
  }, [])

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [activeSession?.messages.length, isSending])

  useEffect(() => {
    const focusTimer = window.setTimeout(() => {
      textareaRef.current?.focus()
    }, 30)
    const handleFocusChat = () => {
      window.setTimeout(() => textareaRef.current?.focus(), 30)
    }
    window.addEventListener('figuma:open-ai-chat', handleFocusChat)
    return () => {
      window.clearTimeout(focusTimer)
      window.removeEventListener('figuma:open-ai-chat', handleFocusChat)
      abortRef.current?.abort()
    }
  }, [])

  const handleNewChat = useCallback(() => {
    abortRef.current?.abort()
    abortRef.current = null
    setIsSending(false)
    setErrorMsg(null)
    const fresh = createNewChatSession(`Chat ${sessions.length + 1}`)
    setSessions((prev) => [fresh, ...prev])
    setActiveChatId(fresh.id)
    window.setTimeout(() => textareaRef.current?.focus(), 20)
  }, [sessions.length])

  const handleDeleteChat = useCallback(() => {
    if (!activeSession) return
    abortRef.current?.abort()
    abortRef.current = null
    setIsSending(false)
    setErrorMsg(null)
    setSessions((prev) => {
      const remaining = prev.filter((s) => s.id !== activeSession.id)
      if (remaining.length === 0) {
        const fresh = createNewChatSession()
        setActiveChatId(fresh.id)
        return [fresh]
      }
      setActiveChatId(remaining[0].id)
      return remaining
    })
  }, [activeSession])

  const handleImageFiles = useCallback(async (files: FileList | File[]) => {
    const imageFiles = Array.from(files).filter((f) => f.type.startsWith('image/'))
    if (imageFiles.length === 0) return

    try {
      const processed = await Promise.all(
        imageFiles.slice(0, MAX_ATTACHED_IMAGES).map((file) => readFileAsImageAttachment(file))
      )
      setAttachedImages((prev) => [...prev, ...processed].slice(0, MAX_ATTACHED_IMAGES))
      setErrorMsg(null)
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not attach image.')
    }
  }, [])

  const removeAttachedImage = useCallback((index: number) => {
    setAttachedImages((prev) => prev.filter((_, idx) => idx !== index))
  }, [])

  const sendMessage = useCallback(
    async (overrideText?: string) => {
      const rawText = (overrideText ?? input).trim()
      const imagesToSend = overrideText ? [] : attachedImages
      if ((!rawText && imagesToSend.length === 0) || isSending || !activeSession) return

      const text = rawText || 'Replicate this design in a new frame on the canvas.'

      const userMsg: AiChatMessage = {
        id: `msg-${Date.now()}-u`,
        role: 'user',
        text,
        timestamp: Date.now(),
        ...(imagesToSend.length > 0 ? { images: imagesToSend } : {}),
      }

      const targetChatId = activeSession.id
      const updatedHistory = [...activeSession.messages, userMsg]
      const autoTitle =
        activeSession.messages.length === 0
          ? text.slice(0, 28) + (text.length > 28 ? '…' : '')
          : activeSession.title

      setSessions((prev) =>
        prev.map((s) =>
          s.id === targetChatId
            ? { ...s, title: autoTitle, updatedAt: Date.now(), messages: updatedHistory }
            : s
        )
      )
      if (!overrideText) {
        setInput('')
        setAttachedImages([])
        if (textareaRef.current) {
          textareaRef.current.style.height = '30px'
          setIsTextareaScrollable(false)
        }
      }
      setErrorMsg(null)
      setIsSending(true)

      abortRef.current?.abort()
      const controller = new AbortController()
      abortRef.current = controller

      try {
        const { reply, appliedCount } = await chatWithGemini({
          messages: updatedHistory,
          editor,
          signal: controller.signal,
        })
        if (controller.signal.aborted) return

        const assistantMsg: AiChatMessage = {
          id: `msg-${Date.now()}-a`,
          role: 'assistant',
          text: reply,
          timestamp: Date.now(),
          appliedCount,
        }

        setSessions((prev) =>
          prev.map((s) =>
            s.id === targetChatId
              ? { ...s, updatedAt: Date.now(), messages: [...s.messages, assistantMsg] }
              : s
          )
        )
      } catch (err) {
        if (controller.signal.aborted) return
        setErrorMsg(err instanceof Error ? err.message : 'Failed to get response from Gemini.')
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null
          setIsSending(false)
        }
      }
    },
    [activeSession, attachedImages, editor, input, isSending]
  )

  const handleStop = useCallback(() => {
    abortRef.current?.abort()
    abortRef.current = null
    setIsSending(false)
  }, [])

  const handleCopyMessage = useCallback(async (msgId: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopiedMsgId(msgId)
      window.setTimeout(() => {
        setCopiedMsgId((prev) => (prev === msgId ? null : prev))
      }, 1500)
    } catch {
    }
  }, [])

  return (
    <div
      className="figuma-ai-chat"
      onKeyDown={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="figuma-ai-chat-toolbar">
        <select
          className="figuma-ai-chat-select"
          value={activeSession?.id ?? ''}
          onChange={(e) => {
            handleStop()
            setErrorMsg(null)
            setActiveChatId(e.target.value)
          }}
          aria-label="Select chat session"
        >
          {sessions.map((s) => (
            <option key={s.id} value={s.id}>
              {s.title}
            </option>
          ))}
        </select>

        <button
          type="button"
          className="figuma-ai-chat-icon-btn is-primary"
          onClick={handleNewChat}
          title="Create new chat"
          aria-label="New chat"
        >
          <PlusSvgIcon />
        </button>

        <button
          type="button"
          className="figuma-ai-chat-icon-btn"
          onClick={handleDeleteChat}
          title="Delete current chat"
          aria-label="Delete chat"
        >
          <TrashSvgIcon />
        </button>
      </div>

      <div className="figuma-ai-chat-messages">
        {!activeSession || activeSession.messages.length === 0 ? (
          <div className="figuma-ai-chat-empty">
            <div className="figuma-ai-chat-empty-badge">
              <SparklesIcon size={18} />
            </div>
            <div className="figuma-ai-chat-empty-title">KarMa AI Chat</div>
            <div className="figuma-ai-chat-empty-sub">
              Ask KarMa AI to design screens, style layers, align layouts, or refine copy.
            </div>
            <div className="figuma-ai-chat-starters">
              {STARTER_PROMPTS.map((starter) => (
                <button
                  key={starter}
                  type="button"
                  className="figuma-ai-chat-starter"
                  onClick={() => void sendMessage(starter)}
                >
                  {starter}
                </button>
              ))}
            </div>
          </div>
        ) : (
          activeSession.messages.map((msg) => (
            <div
              key={msg.id}
              className={`figuma-ai-chat-bubble ${msg.role === 'user' ? 'is-user' : 'is-assistant'}`}
            >
              {msg.images && msg.images.length > 0 && (
                <div className="figuma-ai-chat-bubble-images">
                  {msg.images.map((img, idx) => (
                    <img
                      key={`${msg.id}-img-${idx}`}
                      src={`data:${img.mimeType};base64,${img.data}`}
                      alt={img.name || 'Uploaded reference'}
                      className="figuma-ai-chat-bubble-img"
                    />
                  ))}
                </div>
              )}
              <div className="figuma-ai-chat-bubble-text">
                {msg.role === 'assistant' ? <ChatMarkdown text={msg.text} /> : msg.text}
              </div>
              <div className="figuma-ai-chat-bubble-actions">
                {msg.role === 'assistant' && msg.appliedCount && msg.appliedCount > 0 ? (
                  <span className="figuma-ai-chat-applied">
                    ✓ Applied {msg.appliedCount} change{msg.appliedCount === 1 ? '' : 's'}
                  </span>
                ) : (
                  <span />
                )}
                <button
                  type="button"
                  className="figuma-ai-chat-copy-btn"
                  onClick={() => void handleCopyMessage(msg.id, msg.text)}
                  title="Copy message"
                >
                  <CopySvgIcon />
                  <span>{copiedMsgId === msg.id ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
            </div>
          ))
        )}

        {isSending && (
          <div className="figuma-ai-chat-typing">
            <img src="/loading.gif" alt="Loading..." width="24" height="24" />
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      {errorMsg && <div className="figuma-ai-chat-error">{errorMsg}</div>}

      <div
        className="figuma-ai-chat-composer"
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes('Files')) {
            e.preventDefault()
          }
        }}
        onDrop={(e) => {
          if (e.dataTransfer.files.length > 0) {
            e.preventDefault()
            void handleImageFiles(e.dataTransfer.files)
          }
        }}
      >
        {attachedImages.length > 0 && (
          <div className="figuma-ai-chat-attachments">
            {attachedImages.map((img, idx) => (
              <div key={`${img.name || 'img'}-${idx}`} className="figuma-ai-chat-attachment-chip">
                <img
                  src={`data:${img.mimeType};base64,${img.data}`}
                  alt={img.name || 'Attached'}
                  className="figuma-ai-chat-attachment-thumb"
                />
                <button
                  type="button"
                  className="figuma-ai-chat-attachment-remove"
                  onClick={() => removeAttachedImage(idx)}
                  title="Remove image"
                  aria-label="Remove image"
                >
                  <CloseSvgIcon />
                </button>
              </div>
            ))}
          </div>
        )}
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          multiple
          hidden
          onChange={(e) => {
            if (e.target.files && e.target.files.length > 0) {
              void handleImageFiles(e.target.files)
              e.target.value = ''
            }
          }}
        />
        <div className="figuma-ai-chat-composer-box">
          <button
            type="button"
            className="figuma-ai-chat-attach-btn"
            disabled={isSending || attachedImages.length >= MAX_ATTACHED_IMAGES}
            onClick={() => fileInputRef.current?.click()}
            title="Upload image to replicate"
            aria-label="Upload image"
          >
            <ImageSvgIcon />
          </button>
          <textarea
            ref={textareaRef}
            className={`figuma-ai-chat-textarea ${isTextareaScrollable ? 'is-scrollable' : ''}`}
            rows={1}
            value={input}
            disabled={isSending}
            placeholder={attachedImages.length > 0 ? 'Describe what to replicate or edit...' : 'Ask KarMa AI or paste an image...'}
            onChange={(e) => {
              setInput(e.target.value)
              syncTextareaHeight()
            }}
            onPaste={(e) => {
              const items = e.clipboardData?.items
              if (!items) return
              const imageFiles: File[] = []
              for (const item of Array.from(items)) {
                if (item.type.startsWith('image/')) {
                  const file = item.getAsFile()
                  if (file) imageFiles.push(file)
                }
              }
              if (imageFiles.length > 0) {
                e.preventDefault()
                void handleImageFiles(imageFiles)
              }
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                void sendMessage()
              }
            }}
          />
          {isSending ? (
            <button
              type="button"
              className="figuma-ai-chat-send-btn is-stop"
              onClick={handleStop}
              title="Stop"
              aria-label="Stop response"
            >
              <StopSvgIcon />
            </button>
          ) : (
            <button
              type="button"
              className="figuma-ai-chat-send-btn"
              disabled={!input.trim() && attachedImages.length === 0}
              onClick={() => void sendMessage()}
              title="Send (Enter)"
              aria-label="Send message"
            >
              <SendSvgIcon />
            </button>
          )}
        </div>
        <div className="figuma-ai-chat-hint">
          <span>Enter to send · Paste or upload image</span>
        </div>
      </div>
    </div>
  )
}

