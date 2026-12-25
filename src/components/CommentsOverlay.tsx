import { useEffect, useMemo, useRef, useState } from 'react'
import { useEditor, useValue, type Editor, type TLShapeId } from 'tldraw'
import {
  commentsStore,
  useCommentsState,
  type CanvasComment,
  type DraftComment,
} from '../utils/commentsStore'
import './CommentsOverlay.css'

function resolveCommentPagePoint(
  editor: Editor,
  item: Pick<CanvasComment | DraftComment, 'x' | 'y' | 'targetShapeId' | 'relX' | 'relY'>
): { x: number; y: number } {
  if (item.targetShapeId && item.relX !== undefined && item.relY !== undefined) {
    const bounds = editor.getShapePageBounds(item.targetShapeId)
    if (bounds) {
      return {
        x: bounds.minX + bounds.width * item.relX,
        y: bounds.minY + bounds.height * item.relY,
      }
    }
  }
  return { x: item.x, y: item.y }
}

function formatRelativeTime(timestamp: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000))
  if (diffSec < 60) return 'Just now'
  const diffMin = Math.floor(diffSec / 60)
  if (diffMin < 60) return `${diffMin}m ago`
  const diffHr = Math.floor(diffMin / 60)
  if (diffHr < 24) return `${diffHr}h ago`
  const diffDay = Math.floor(diffHr / 24)
  return `${diffDay}d ago`
}

function getInitials(author: string): string {
  const parts = author.trim().split(/\s+/)
  if (parts.length === 0 || !parts[0]) return 'Y'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
}

function DraftComposer({
  draft,
  screenX,
  screenY,
  flipLeft,
}: {
  draft: DraftComment
  screenX: number
  screenY: number
  flipLeft: boolean
}) {
  const [text, setText] = useState('')
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    textareaRef.current?.focus()
  }, [draft])

  const submit = () => {
    const createdId = commentsStore.createComment(draft, text)
    if (createdId) {
      setText('')
    }
  }

  return (
    <div
      className="figuma-comment-anchor"
      style={{ transform: `translate3d(${screenX}px, ${screenY}px, 0)` }}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="figuma-comment-pin is-draft is-active" aria-hidden="true">
        <span className="figuma-comment-pin-badge">+</span>
      </div>
      <div
        className={`figuma-comment-popover ${flipLeft ? 'is-flipped-left' : ''}`}
        role="dialog"
        aria-label="New comment"
        onKeyDown={(e) => e.stopPropagation()}
      >
        <div className="figuma-comment-composer">
          <textarea
            ref={textareaRef}
            className="figuma-comment-input"
            placeholder="Add a comment..."
            rows={2}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              e.stopPropagation()
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                submit()
              } else if (e.key === 'Escape') {
                e.preventDefault()
                commentsStore.closeDraft()
              }
            }}
          />
          <div className="figuma-comment-composer-actions">
            <button
              type="button"
              className="figuma-comment-btn-ghost"
              onClick={() => commentsStore.closeDraft()}
            >
              Cancel
            </button>
            <button
              type="button"
              className="figuma-comment-btn-primary"
              disabled={!text.trim()}
              onClick={submit}
            >
              Post
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

function CommentThreadPopover({
  comment,
  flipLeft,
}: {
  comment: CanvasComment
  flipLeft: boolean
}) {
  const [replyText, setReplyText] = useState('')
  const replyRef = useRef<HTMLTextAreaElement>(null)

  const submitReply = () => {
    if (!replyText.trim()) return
    commentsStore.addReply(comment.id, replyText)
    setReplyText('')
    replyRef.current?.focus()
  }

  return (
    <div
      className={`figuma-comment-popover ${flipLeft ? 'is-flipped-left' : ''}`}
      role="dialog"
      aria-label="Comment thread"
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
    >
      <div className="figuma-comment-popover-header">
        <span className="figuma-comment-popover-title">
          Comment {comment.resolved ? '(Resolved)' : ''}
        </span>
        <div className="figuma-comment-header-actions">
          <button
            type="button"
            className={`figuma-comment-icon-btn ${comment.resolved ? 'is-resolved' : ''}`}
            title={comment.resolved ? 'Reopen comment' : 'Resolve comment'}
            aria-label={comment.resolved ? 'Reopen comment' : 'Resolve comment'}
            onClick={() => commentsStore.toggleResolved(comment.id)}
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M3.5 8.5l3 3 6-6.5" />
            </svg>
          </button>
          <button
            type="button"
            className="figuma-comment-icon-btn is-danger"
            title="Delete comment"
            aria-label="Delete comment"
            onClick={() => commentsStore.deleteComment(comment.id)}
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M3.5 4.5h9M6.5 2.5h3M5.5 4.5v8.5h5V4.5" />
            </svg>
          </button>
          <button
            type="button"
            className="figuma-comment-icon-btn"
            title="Close"
            aria-label="Close"
            onClick={() => commentsStore.setActiveCommentId(null)}
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
            >
              <path d="M4 4l8 8M12 4l-8 8" />
            </svg>
          </button>
        </div>
      </div>

      <div className="figuma-comment-thread">
        {comment.replies.map((reply) => (
          <div key={reply.id} className="figuma-comment-reply">
            <div className="figuma-comment-avatar">{getInitials(reply.author)}</div>
            <div className="figuma-comment-reply-body">
              <div className="figuma-comment-reply-meta">
                <span className="figuma-comment-author">{reply.author}</span>
                <span className="figuma-comment-time">
                  {formatRelativeTime(reply.createdAt)}
                </span>
              </div>
              <div className="figuma-comment-text">{reply.text}</div>
            </div>
          </div>
        ))}
      </div>

      <div className="figuma-comment-reply-composer">
        <textarea
          ref={replyRef}
          className="figuma-comment-input"
          placeholder="Reply..."
          rows={1}
          value={replyText}
          onChange={(e) => setReplyText(e.target.value)}
          onKeyDown={(e) => {
            e.stopPropagation()
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              submitReply()
            } else if (e.key === 'Escape') {
              e.preventDefault()
              commentsStore.setActiveCommentId(null)
            }
          }}
        />
        <button
          type="button"
          className="figuma-comment-btn-primary"
          disabled={!replyText.trim()}
          onClick={submitReply}
        >
          Send
        </button>
      </div>
    </div>
  )
}

function CommentPinItem({
  comment,
  index,
  screenX,
  screenY,
  isActive,
  flipLeft,
}: {
  comment: CanvasComment
  index: number
  screenX: number
  screenY: number
  isActive: boolean
  flipLeft: boolean
}) {
  const editor = useEditor()
  const [dragScreenPos, setDragScreenPos] = useState<{ x: number; y: number } | null>(null)

  const handlePinPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return
    e.stopPropagation()

    const startX = e.clientX
    const startY = e.clientY
    let moved = false

    const handleMove = (moveEvt: PointerEvent) => {
      const dx = moveEvt.clientX - startX
      const dy = moveEvt.clientY - startY
      if (!moved && Math.hypot(dx, dy) > 4) {
        moved = true
      }
      if (moved) {
        setDragScreenPos({
          x: screenX + dx,
          y: screenY + dy,
        })
      }
    }

    const handleUp = (upEvt: PointerEvent) => {
      window.removeEventListener('pointermove', handleMove)
      window.removeEventListener('pointerup', handleUp)
      setDragScreenPos(null)

      if (!moved) {
        commentsStore.setActiveCommentId(isActive ? null : comment.id)
        return
      }

      const dx = upEvt.clientX - startX
      const dy = upEvt.clientY - startY
      const camera = editor.getCamera()
      const pagePoint = {
        x: (screenX + dx) / camera.z - camera.x,
        y: (screenY + dy) / camera.z - camera.y,
      }

      const hitShape = editor.getShapeAtPoint(pagePoint, {
        hitInside: true,
        hitFrameInside: true,
      })

      let targetShapeId: TLShapeId | undefined = hitShape?.id
      let relX: number | undefined
      let relY: number | undefined

      if (hitShape) {
        const bounds = editor.getShapePageBounds(hitShape)
        if (bounds && bounds.width > 0 && bounds.height > 0) {
          relX = (pagePoint.x - bounds.minX) / bounds.width
          relY = (pagePoint.y - bounds.minY) / bounds.height
        } else {
          targetShapeId = undefined
        }
      }

      commentsStore.updatePosition(comment.id, pagePoint.x, pagePoint.y, {
        targetShapeId,
        relX,
        relY,
      })
    }

    window.addEventListener('pointermove', handleMove)
    window.addEventListener('pointerup', handleUp)
  }

  const renderX = dragScreenPos ? dragScreenPos.x : screenX
  const renderY = dragScreenPos ? dragScreenPos.y : screenY
  const firstAuthor = comment.replies[0]?.author ?? 'You'

  return (
    <div
      className="figuma-comment-anchor"
      style={{
        transform: `translate3d(${renderX}px, ${renderY}px, 0)`,
        zIndex: isActive ? 20 : 10,
      }}
    >
      <button
        type="button"
        className={`figuma-comment-pin ${isActive ? 'is-active' : ''} ${
          comment.resolved ? 'is-resolved' : ''
        }`}
        onPointerDown={handlePinPointerDown}
        aria-label={`Comment #${index + 1} by ${firstAuthor}`}
        aria-expanded={isActive}
      >
        <span className="figuma-comment-pin-badge">{getInitials(firstAuthor)}</span>
        {comment.replies.length > 1 && (
          <span className="figuma-comment-pin-count">{comment.replies.length}</span>
        )}
      </button>

      {isActive && <CommentThreadPopover comment={comment} flipLeft={flipLeft} />}
    </div>
  )
}

export function CommentsOverlay() {
  const editor = useEditor()
  const { comments, activeCommentId, draftComment, showResolved } = useCommentsState()

  const pageId = useValue('comments-page-id', () => editor.getCurrentPageId(), [editor])
  const currentToolId = useValue('comments-tool-id', () => editor.getCurrentToolId(), [editor])

  const pageComments = useMemo(
    () => comments.filter((c) => c.pageId === pageId),
    [comments, pageId]
  )

  const resolvedCount = useMemo(
    () => pageComments.reduce((acc, c) => (c.resolved ? acc + 1 : acc), 0),
    [pageComments]
  )

  // Close open popover when user clicks empty canvas outside comment tool
  useEffect(() => {
    if (!activeCommentId && !draftComment) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        commentsStore.closeDraft()
        commentsStore.setActiveCommentId(null)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [activeCommentId, draftComment])

  const camera = useValue('comments-camera', () => editor.getCamera(), [editor])
  const viewport = useValue('comments-viewport', () => editor.getViewportPageBounds(), [editor])

  // Only resolve shape bounds for comments on this page that have an anchor
  const visibleItems = useValue(
    'comments-visible-positions',
    () => {
      const pad = 64 / Math.max(camera.z, 0.01)
      const minX = viewport.minX - pad
      const maxX = viewport.maxX + pad
      const minY = viewport.minY - pad
      const maxY = viewport.maxY + pad

      const result: Array<{
        comment: CanvasComment
        index: number
        screenX: number
        screenY: number
      }> = []

      for (let i = 0; i < pageComments.length; i++) {
        const c = pageComments[i]
        if (c.resolved && !showResolved && c.id !== activeCommentId) continue

        const pagePt = resolveCommentPagePoint(editor, c)
        const isActive = c.id === activeCommentId
        if (
          !isActive &&
          (pagePt.x < minX || pagePt.x > maxX || pagePt.y < minY || pagePt.y > maxY)
        ) {
          continue
        }

        result.push({
          comment: c,
          index: i,
          screenX: (pagePt.x + camera.x) * camera.z,
          screenY: (pagePt.y + camera.y) * camera.z,
        })
      }

      return result
    },
    [editor, pageComments, showResolved, activeCommentId, camera, viewport]
  )

  const draftScreen = useValue(
    'comments-draft-pos',
    () => {
      if (!draftComment || draftComment.pageId !== pageId) return null
      const pagePt = resolveCommentPagePoint(editor, draftComment)
      return {
        screenX: (pagePt.x + camera.x) * camera.z,
        screenY: (pagePt.y + camera.y) * camera.z,
      }
    },
    [editor, draftComment, pageId, camera]
  )

  const flipThreshold = typeof window !== 'undefined' ? window.innerWidth - 340 : 900

  return (
    <div className="figuma-comments-layer" aria-label="Canvas comments">
      {resolvedCount > 0 && (currentToolId === 'comment' || showResolved) && (
        <button
          type="button"
          className={`figuma-comments-resolved-pill ${showResolved ? 'is-active' : ''}`}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => commentsStore.setShowResolved(!showResolved)}
        >
          {showResolved ? 'Hide' : 'Show'} resolved ({resolvedCount})
        </button>
      )}

      {visibleItems.map(({ comment, index, screenX, screenY }) => (
        <CommentPinItem
          key={comment.id}
          comment={comment}
          index={index}
          screenX={screenX}
          screenY={screenY}
          isActive={comment.id === activeCommentId}
          flipLeft={screenX > flipThreshold}
        />
      ))}

      {draftComment && draftScreen && (
        <DraftComposer
          draft={draftComment}
          screenX={draftScreen.screenX}
          screenY={draftScreen.screenY}
          flipLeft={draftScreen.screenX > flipThreshold}
        />
      )}
    </div>
  )
}

