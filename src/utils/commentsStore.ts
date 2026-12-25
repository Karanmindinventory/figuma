import { useSyncExternalStore } from 'react'
import type { TLShapeId } from 'tldraw'

export interface CommentReply {
  id: string
  author: string
  text: string
  createdAt: number
}

export interface CanvasComment {
  id: string
  pageId: string
  x: number
  y: number
  targetShapeId?: TLShapeId
  relX?: number
  relY?: number
  resolved: boolean
  createdAt: number
  replies: CommentReply[]
}

export interface DraftComment {
  pageId: string
  x: number
  y: number
  targetShapeId?: TLShapeId
  relX?: number
  relY?: number
}

interface CommentsState {
  comments: CanvasComment[]
  activeCommentId: string | null
  draftComment: DraftComment | null
  showResolved: boolean
}

const STORAGE_KEY = 'figuma-comments-v1'
const DEFAULT_AUTHOR = 'You'

function generateId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`
}

function loadInitialComments(): CanvasComment[] {
  if (typeof window === 'undefined') return []
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as CanvasComment[]) : []
  } catch {
    return []
  }
}

function persistComments(comments: CanvasComment[]) {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(comments))
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

let state: CommentsState = {
  comments: loadInitialComments(),
  activeCommentId: null,
  draftComment: null,
  showResolved: false,
}

const listeners = new Set<() => void>()

function emit() {
  for (const listener of listeners) {
    listener()
  }
}

function setState(updater: (prev: CommentsState) => CommentsState, persist = false) {
  const next = updater(state)
  if (next === state) return
  state = next
  if (persist) {
    persistComments(state.comments)
  }
  emit()
}

export const commentsStore = {
  subscribe(listener: () => void) {
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
    }
  },

  getSnapshot(): CommentsState {
    return state
  },

  openDraft(draft: DraftComment) {
    setState((prev) => ({
      ...prev,
      activeCommentId: null,
      draftComment: draft,
    }))
  },

  closeDraft() {
    setState((prev) => (prev.draftComment ? { ...prev, draftComment: null } : prev))
  },

  setActiveCommentId(id: string | null) {
    setState((prev) => ({
      ...prev,
      activeCommentId: id,
      draftComment: id ? null : prev.draftComment,
    }))
  },

  setShowResolved(show: boolean) {
    setState((prev) => (prev.showResolved === show ? prev : { ...prev, showResolved: show }))
  },

  createComment(
    draft: DraftComment,
    text: string,
    author = DEFAULT_AUTHOR
  ): string | null {
    const trimmed = text.trim()
    if (!trimmed) return null

    const id = generateId('cmt')
    const now = Date.now()
    const newComment: CanvasComment = {
      id,
      pageId: draft.pageId,
      x: draft.x,
      y: draft.y,
      targetShapeId: draft.targetShapeId,
      relX: draft.relX,
      relY: draft.relY,
      resolved: false,
      createdAt: now,
      replies: [
        {
          id: generateId('rep'),
          author,
          text: trimmed,
          createdAt: now,
        },
      ],
    }

    setState(
      (prev) => ({
        ...prev,
        comments: [...prev.comments, newComment],
        activeCommentId: id,
        draftComment: null,
      }),
      true
    )

    return id
  },

  addReply(commentId: string, text: string, author = DEFAULT_AUTHOR) {
    const trimmed = text.trim()
    if (!trimmed) return

    const reply: CommentReply = {
      id: generateId('rep'),
      author,
      text: trimmed,
      createdAt: Date.now(),
    }

    setState(
      (prev) => ({
        ...prev,
        comments: prev.comments.map((c) =>
          c.id === commentId ? { ...c, replies: [...c.replies, reply] } : c
        ),
      }),
      true
    )
  },

  toggleResolved(commentId: string) {
    setState(
      (prev) => ({
        ...prev,
        comments: prev.comments.map((c) =>
          c.id === commentId ? { ...c, resolved: !c.resolved } : c
        ),
        activeCommentId:
          prev.activeCommentId === commentId ? null : prev.activeCommentId,
      }),
      true
    )
  },

  deleteComment(commentId: string) {
    setState(
      (prev) => ({
        ...prev,
        comments: prev.comments.filter((c) => c.id !== commentId),
        activeCommentId:
          prev.activeCommentId === commentId ? null : prev.activeCommentId,
      }),
      true
    )
  },

  updatePosition(
    commentId: string,
    x: number,
    y: number,
    anchor?: { targetShapeId?: TLShapeId; relX?: number; relY?: number }
  ) {
    setState(
      (prev) => ({
        ...prev,
        comments: prev.comments.map((c) =>
          c.id === commentId
            ? {
                ...c,
                x,
                y,
                targetShapeId: anchor?.targetShapeId,
                relX: anchor?.relX,
                relY: anchor?.relY,
              }
            : c
        ),
      }),
      true
    )
  },
}

export function useCommentsState(): CommentsState {
  return useSyncExternalStore(
    commentsStore.subscribe,
    commentsStore.getSnapshot,
    commentsStore.getSnapshot
  )
}

