import { useEffect, useRef } from 'react'
import { HTMLContainer } from 'tldraw'
import {
  DEFAULT_IMAGE_ADJUST,
  getImageFilterCss,
  type FigumaFillLayer,
} from '../utils/figumaStyle'

interface ImageFillLayerViewProps {
  layer: FigumaFillLayer
  w: number
  h: number
  clipId: string
  forExport?: boolean
  onScrollOffsetChange?: (nextX: number, nextY: number) => void
}

export function ImageFillLayerView({
  layer,
  w,
  h,
  clipId,
  forExport = false,
  onScrollOffsetChange,
}: ImageFillLayerViewProps) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const programmaticScrollRef = useRef(false)
  const fit = layer.imageFit ?? 'cover'
  const offsetX = layer.imageOffsetX ?? 50
  const offsetY = layer.imageOffsetY ?? 50
  const scale = layer.imageScale ?? 100
  const isScroll = fit === 'scroll'
  const layerOpacity = layer.opacity / 100

  const applyScrollPosition = () => {
    if (!isScroll || !scrollRef.current) return
    const el = scrollRef.current
    const maxScrollX = Math.max(0, el.scrollWidth - el.clientWidth)
    const maxScrollY = Math.max(0, el.scrollHeight - el.clientHeight)
    const targetLeft = Math.round((offsetX / 100) * maxScrollX)
    const targetTop = Math.round((offsetY / 100) * maxScrollY)
    if (el.scrollLeft !== targetLeft || el.scrollTop !== targetTop) {
      programmaticScrollRef.current = true
      el.scrollLeft = targetLeft
      el.scrollTop = targetTop
      requestAnimationFrame(() => {
        programmaticScrollRef.current = false
      })
    }
  }

  useEffect(() => {
    applyScrollPosition()
  }, [isScroll, offsetX, offsetY, scale, w, h, layer.imageSrc])

  const handleScroll = () => {
    if (programmaticScrollRef.current || !onScrollOffsetChange || !scrollRef.current) return
    const el = scrollRef.current
    const maxScrollX = Math.max(0, el.scrollWidth - el.clientWidth)
    const maxScrollY = Math.max(0, el.scrollHeight - el.clientHeight)
    const nextX = maxScrollX > 0 ? Math.round((el.scrollLeft / maxScrollX) * 100) : offsetX
    const nextY = maxScrollY > 0 ? Math.round((el.scrollTop / maxScrollY) * 100) : offsetY
    if (nextX !== Math.round(offsetX) || nextY !== Math.round(offsetY)) {
      onScrollOffsetChange(nextX, nextY)
    }
  }

  if (!layer.imageSrc) return null

  if (forExport) {
    const preserveAspectRatio =
      fit === 'contain' ? 'xMidYMid meet' : 'xMidYMid slice'
    const filterCss = getImageFilterCss(layer.imageAdjust ?? DEFAULT_IMAGE_ADJUST)
    return (
      <image
        href={layer.imageSrc}
        x={0}
        y={0}
        width={w}
        height={h}
        preserveAspectRatio={preserveAspectRatio}
        clipPath={`url(#${clipId})`}
        opacity={layerOpacity}
        style={filterCss && filterCss !== 'none' ? { filter: filterCss } : undefined}
        data-figuma-fit={fit}
        data-figuma-offset-x={String(offsetX)}
        data-figuma-offset-y={String(offsetY)}
        data-figuma-scale={String(scale)}
        data-figuma-w={String(w)}
        data-figuma-h={String(h)}
      />
    )
  }

  return (
    <foreignObject
      x={0}
      y={0}
      width={w}
      height={h}
      clipPath={`url(#${clipId})`}
    >
      {isScroll ? (
        <div
          ref={scrollRef}
          onWheel={(e) => e.stopPropagation()}
          onScroll={handleScroll}
          style={{
            width: '100%',
            height: '100%',
            overflow: 'auto',
            pointerEvents: 'auto',
            opacity: layerOpacity,
            filter: getImageFilterCss(layer.imageAdjust ?? DEFAULT_IMAGE_ADJUST),
          }}
        >
          <img
            src={layer.imageSrc}
            alt=""
            draggable={false}
            onLoad={applyScrollPosition}
            style={{
              display: 'block',
              width: scale === 100 ? 'auto' : `${scale}%`,
              minWidth: '100%',
              height: 'auto',
              maxWidth: 'none',
              userSelect: 'none',
            }}
          />
        </div>
      ) : (
        <div
          style={{
            width: '100%',
            height: '100%',
            opacity: layerOpacity,
            backgroundImage: `url(${layer.imageSrc})`,
            backgroundSize:
              fit === 'contain'
                ? 'contain'
                : fit === 'tile'
                  ? 'auto'
                  : scale !== 100
                    ? `${scale}%`
                    : 'cover',
            backgroundRepeat: fit === 'tile' ? 'repeat' : 'no-repeat',
            backgroundPosition:
              fit === 'cover' ? `${offsetX}% ${offsetY}%` : 'center',
            filter: getImageFilterCss(layer.imageAdjust ?? DEFAULT_IMAGE_ADJUST),
          }}
        />
      )}
    </foreignObject>
  )
}

export function ScrollableImageContent({
  src,
  w,
  h,
  offsetX,
  offsetY,
  scale,
  onScrollOffsetChange,
}: {
  src: string
  w: number
  h: number
  offsetX: number
  offsetY: number
  scale: number
  onScrollOffsetChange?: (nextX: number, nextY: number) => void
}) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const programmaticScrollRef = useRef(false)

  const applyScrollPosition = () => {
    const el = scrollRef.current
    if (!el) return
    const maxScrollX = Math.max(0, el.scrollWidth - el.clientWidth)
    const maxScrollY = Math.max(0, el.scrollHeight - el.clientHeight)
    const targetLeft = Math.round((offsetX / 100) * maxScrollX)
    const targetTop = Math.round((offsetY / 100) * maxScrollY)
    if (el.scrollLeft !== targetLeft || el.scrollTop !== targetTop) {
      programmaticScrollRef.current = true
      el.scrollLeft = targetLeft
      el.scrollTop = targetTop
      requestAnimationFrame(() => {
        programmaticScrollRef.current = false
      })
    }
  }

  useEffect(() => {
    applyScrollPosition()
  }, [offsetX, offsetY, scale, w, h, src])

  const handleScroll = () => {
    if (programmaticScrollRef.current || !onScrollOffsetChange || !scrollRef.current) return
    const el = scrollRef.current
    const maxScrollX = Math.max(0, el.scrollWidth - el.clientWidth)
    const maxScrollY = Math.max(0, el.scrollHeight - el.clientHeight)
    const nextX = maxScrollX > 0 ? Math.round((el.scrollLeft / maxScrollX) * 100) : offsetX
    const nextY = maxScrollY > 0 ? Math.round((el.scrollTop / maxScrollY) * 100) : offsetY
    if (nextX !== Math.round(offsetX) || nextY !== Math.round(offsetY)) {
      onScrollOffsetChange(nextX, nextY)
    }
  }

  return (
    <HTMLContainer
      style={{
        width: w,
        height: h,
        pointerEvents: 'all',
        overflow: 'hidden',
      }}
    >
      <div
        ref={scrollRef}
        onWheel={(e) => e.stopPropagation()}
        onScroll={handleScroll}
        style={{
          width: '100%',
          height: '100%',
          overflow: 'auto',
          pointerEvents: 'auto',
        }}
      >
        <img
          src={src}
          alt=""
          draggable={false}
          onLoad={applyScrollPosition}
          style={{
            display: 'block',
            width: scale === 100 ? 'auto' : `${scale}%`,
            minWidth: '100%',
            height: 'auto',
            maxWidth: 'none',
            userSelect: 'none',
          }}
        />
      </div>
    </HTMLContainer>
  )
}
