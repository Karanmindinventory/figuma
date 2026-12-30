import { StateNode, type TLKeyboardEventInfo, type TLPointerEventInfo } from 'tldraw'
import { commentsStore } from '../utils/commentsStore'

export class CommentTool extends StateNode {
  static override id = 'comment'

  override onEnter() {
    this.editor.setCursor({ type: 'cross', rotation: 0 })
  }

  override onExit() {
    this.editor.setCursor({ type: 'default', rotation: 0 })
  }

  override onPointerDown(info: TLPointerEventInfo) {
    if (info.button !== 0) return

    const pagePoint = this.editor.screenToPage(info.point)
    const pageId = this.editor.getCurrentPageId()

    const hitShape = this.editor.getShapeAtPoint(pagePoint, {
      hitInside: true,
      hitFrameInside: true,
    })

    let targetShapeId = hitShape?.id
    let relX: number | undefined
    let relY: number | undefined

    if (hitShape) {
      const bounds = this.editor.getShapePageBounds(hitShape)
      if (bounds && bounds.width > 0 && bounds.height > 0) {
        relX = (pagePoint.x - bounds.minX) / bounds.width
        relY = (pagePoint.y - bounds.minY) / bounds.height
      } else {
        targetShapeId = undefined
      }
    }

    commentsStore.openDraft({
      pageId,
      x: pagePoint.x,
      y: pagePoint.y,
      targetShapeId,
      relX,
      relY,
    })
  }

  override onKeyDown(info: TLKeyboardEventInfo) {
    if (info.key === 'Escape') {
      commentsStore.closeDraft()
      commentsStore.setActiveCommentId(null)
      this.editor.setCurrentTool('select')
    }
  }
}

