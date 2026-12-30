import { useState } from 'react'
import { type Editor, type TLShape } from 'tldraw'
import {
  exportShapesToFile,
  getExportTargetIds,
  type ExportFormat,
} from '../utils/exportShapes'

const EXPORT_SCALES = [0.5, 1, 1.5, 2, 3, 4] as const

const FORMAT_LABELS: Record<ExportFormat, string> = {
  png: 'PNG',
  jpeg: 'JPEG',
  svg: 'SVG',
}

interface ExportSectionProps {
  editor: Editor
  selectedShapes: TLShape[]
}

export function ExportSection({ editor, selectedShapes }: ExportSectionProps) {
  const [format, setFormat] = useState<ExportFormat>('png')
  const [scale, setScale] = useState<number>(1)
  const [includeBackground, setIncludeBackground] = useState<boolean>(false)
  const [isExporting, setIsExporting] = useState<boolean>(false)
  const [status, setStatus] = useState<string | null>(null)

  const targetIds = getExportTargetIds(editor, selectedShapes)
  const hasTargets = targetIds.length > 0
  const isSvg = format === 'svg'
  const isJpeg = format === 'jpeg'

  const targetSummary =
    selectedShapes.length > 1
      ? `${selectedShapes.length} layers`
      : selectedShapes.length === 1
        ? 'layer'
        : 'page'

  const handleExport = async () => {
    if (!hasTargets || isExporting) return
    setIsExporting(true)
    setStatus(null)
    try {
      const res = await exportShapesToFile(editor, selectedShapes, {
        format,
        scale,
        background: isJpeg ? true : includeBackground,
      })
      setStatus(`Exported ${res.filename} (${res.width}×${res.height})`)
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Export failed')
    } finally {
      setIsExporting(false)
    }
  }

  return (
    <section className="figuma-section figuma-section--last">
      <div className="figuma-section-title">
        <span>Export</span>
        <span className="figuma-export-target-badge">{targetSummary}</span>
      </div>

      <div className="figuma-export-row">
        <select
          className="figuma-export-select"
          aria-label="Export scale"
          value={isSvg ? 1 : scale}
          disabled={isSvg}
          onChange={(e) => setScale(Number(e.target.value))}
          title={isSvg ? 'SVG is vector (scale-independent)' : 'Export scale'}
        >
          {EXPORT_SCALES.map((s) => (
            <option key={s} value={s}>
              {s}x
            </option>
          ))}
        </select>

        <select
          className="figuma-export-select"
          aria-label="Export format"
          value={format}
          onChange={(e) => {
            setFormat(e.target.value as ExportFormat)
            setStatus(null)
          }}
        >
          <option value="png">PNG</option>
          <option value="jpeg">JPEG</option>
          <option value="svg">SVG</option>
        </select>
      </div>

      <label className="figuma-export-bg-toggle">
        <input
          type="checkbox"
          checked={isJpeg ? true : includeBackground}
          disabled={isJpeg}
          onChange={(e) => setIncludeBackground(e.target.checked)}
        />
        <span>
          {isJpeg ? 'Background included (JPEG)' : 'Include background'}
        </span>
      </label>

      <button
        type="button"
        className="figuma-export-btn"
        disabled={!hasTargets || isExporting}
        onClick={handleExport}
      >
        {isExporting ? 'Exporting…' : `Export ${FORMAT_LABELS[format]}`}
      </button>

      {status ? <div className="figuma-export-status">{status}</div> : null}
    </section>
  )
}

