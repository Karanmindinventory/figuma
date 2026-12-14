import { DefaultDashStyle, Tldraw } from 'tldraw'
import 'tldraw/tldraw.css'
import './App.css'
import { BottomToolbar } from './components/BottomToolbar'
import { DistanceGuidesOverlay } from './components/DistanceGuidesOverlay'
import { RightPanel } from './components/RightPanel'
import { ClippedFrameShapeUtil } from './shapes/ClippedFrameShapeUtil'
import {
  SmartArrowShapeUtil,
  SmartBookmarkShapeUtil,
  SmartDrawShapeUtil,
  SmartEmbedShapeUtil,
  SmartGeoShapeUtil,
  SmartImageShapeUtil,
  SmartLineShapeUtil,
  SmartNoteShapeUtil,
  SmartTextShapeUtil,
  SmartVideoShapeUtil,
} from './shapes/SmartSnapShapeUtils'

const CUSTOM_SHAPE_UTILS = [
  ClippedFrameShapeUtil,
  SmartGeoShapeUtil,
  SmartDrawShapeUtil,
  SmartLineShapeUtil,
  SmartArrowShapeUtil,
  SmartTextShapeUtil,
  SmartNoteShapeUtil,
  SmartImageShapeUtil,
  SmartVideoShapeUtil,
  SmartEmbedShapeUtil,
  SmartBookmarkShapeUtil,
]

function App() {

  return (
    <div
      style={{ position: 'fixed', inset: 0 }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <Tldraw
        hideUi
        shapeUtils={CUSTOM_SHAPE_UTILS}
        onMount={(editor) => {
          editor.user.updateUserPreferences({ isSnapMode: true })
          editor.setStyleForNextShapes(DefaultDashStyle, 'solid')
        }}
        components={{
          ContextMenu: null,
          InFrontOfTheCanvas: DistanceGuidesOverlay,
        }}
      >
        <RightPanel />
        <BottomToolbar />
      </Tldraw>
    </div>
  )
}

export default App
