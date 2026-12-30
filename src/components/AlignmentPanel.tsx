import { useEffect } from 'react'
import { track, useEditor } from 'tldraw'
import {
  AlignBottomIcon,
  AlignCenterHorizontalIcon,
  AlignCenterVerticalIcon,
  AlignLeftIcon,
  AlignRightIcon,
  AlignTopIcon,
  DistributeHorizontalIcon,
  DistributeVerticalIcon,
} from '../svg/element'
import {
  alignSelection,
  canAlignSelection,
  canDistributeSelection,
  distributeSelection,
  getParentFrame,
  type AlignOperation,
} from '../utils/alignment'
import './AlignmentPanel.css'

const ALIGN_ACTIONS: {
  op: AlignOperation
  label: string
  shortcut: string
  key: string
  Icon: typeof AlignLeftIcon
}[] = [
    { op: 'left', label: 'Align left', shortcut: 'Alt+A', key: 'a', Icon: AlignLeftIcon },
    {
      op: 'center-horizontal',
      label: 'Align horizontal centers',
      shortcut: 'Alt+H',
      key: 'h',
      Icon: AlignCenterHorizontalIcon,
    },
    { op: 'right', label: 'Align right', shortcut: 'Alt+D', key: 'd', Icon: AlignRightIcon },
    { op: 'top', label: 'Align top', shortcut: 'Alt+W', key: 'w', Icon: AlignTopIcon },
    {
      op: 'center-vertical',
      label: 'Align vertical centers',
      shortcut: 'Alt+V',
      key: 'v',
      Icon: AlignCenterVerticalIcon,
    },
    { op: 'bottom', label: 'Align bottom', shortcut: 'Alt+S', key: 's', Icon: AlignBottomIcon },
  ]

export const AlignmentPanel = track(function AlignmentPanelInner() {
  const editor = useEditor()
  const selectedIds = editor.getSelectedShapeIds()

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!e.altKey || e.metaKey || e.ctrlKey) return
      const target = e.target as HTMLElement | null
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return
      }
      if (!canAlignSelection(editor)) return

      const key = e.key.toLowerCase()
      const action = ALIGN_ACTIONS.find((a) => a.key === key)
      if (!action) return

      e.preventDefault()
      alignSelection(editor, action.op)
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [editor])

  if (selectedIds.length === 0) return null

  const alignEnabled = canAlignSelection(editor)
  const distributeEnabled = canDistributeSelection(editor)

  let contextLabel = 'Select 2+ or inside frame'
  if (selectedIds.length >= 2) {
    contextLabel = `${selectedIds.length} selected`
  } else if (selectedIds.length === 1) {
    const shape = editor.getShape(selectedIds[0])
    if (shape && getParentFrame(editor, shape)) {
      contextLabel = 'To frame'
    }
  }

  return (
    <div
      className="figuma-align-anchor"
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="figuma-align-panel" role="toolbar" aria-label="Alignment">
        <div className="figuma-align-header">
          <span className="figuma-align-title">Align</span>
          <span className="figuma-align-context">{contextLabel}</span>
        </div>
        <div className="figuma-align-row">
          {ALIGN_ACTIONS.map(({ op, label, shortcut, Icon }) => (
            <button
              key={op}
              type="button"
              className="figuma-align-btn"
              disabled={!alignEnabled}
              title={`${label} (${shortcut})`}
              aria-label={label}
              onClick={() => alignSelection(editor, op)}
            >
              <Icon />
            </button>
          ))}
          <div className="figuma-align-divider" />
          <button
            type="button"
            className="figuma-align-btn"
            disabled={!distributeEnabled}
            title="Distribute horizontal spacing"
            aria-label="Distribute horizontal spacing"
            onClick={() => distributeSelection(editor, 'horizontal')}
          >
            <DistributeHorizontalIcon />
          </button>
          <button
            type="button"
            className="figuma-align-btn"
            disabled={!distributeEnabled}
            title="Distribute vertical spacing"
            aria-label="Distribute vertical spacing"
            onClick={() => distributeSelection(editor, 'vertical')}
          >
            <DistributeVerticalIcon />
          </button>
        </div>
      </div>
    </div>
  )
})

