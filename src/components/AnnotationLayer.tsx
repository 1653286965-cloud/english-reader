import { StickyNote } from 'lucide-react'
import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import type {
  AnnotationColor,
  AnnotationPoint,
  AnnotationRecord,
  AnnotationTool,
  StickyAnnotation
} from '../types'
import {
  clampAnnotationPoint,
  isPencilDrawingPointer,
  shouldAppendStrokePoint,
  type AnnotationDrawingTool
} from '../lib/annotations'
import { ellipsePointsFromDrag } from '../lib/annotationGestures'

interface AnnotationLayerProps {
  paragraphIndex: number
  enabled: boolean
  tool: AnnotationDrawingTool
  color: AnnotationColor
  annotations: AnnotationRecord[]
  onCreateStroke: (
    paragraphIndex: number,
    tool: AnnotationTool,
    color: AnnotationColor,
    points: AnnotationPoint[]
  ) => void
  onDeleteAnnotation: (annotation: AnnotationRecord) => void
  onPlaceSticky: (paragraphIndex: number, x: number, y: number) => void
  onOpenSticky: (annotation: StickyAnnotation) => void
}

function pointsAttribute(points: AnnotationPoint[]): string {
  return points.map((point) => `${point.x * 1000},${point.y * 1000}`).join(' ')
}

export function AnnotationLayer({
  paragraphIndex,
  enabled,
  tool,
  color,
  annotations,
  onCreateStroke,
  onDeleteAnnotation,
  onPlaceSticky,
  onOpenSticky
}: AnnotationLayerProps) {
  const surfaceRef = useRef<SVGSVGElement>(null)
  const drawingRef = useRef(false)
  const pointerIdRef = useRef<number | null>(null)
  const draftRef = useRef<AnnotationPoint[]>([])
  const [draft, setDraft] = useState<AnnotationPoint[]>([])

  const strokes = annotations.filter((annotation) => annotation.type === 'stroke')
  const stickies = annotations.filter(
    (annotation): annotation is StickyAnnotation => annotation.type === 'sticky'
  )

  function pointFromClient(clientX: number, clientY: number) {
    const rect = surfaceRef.current?.getBoundingClientRect()
    if (!rect || rect.width <= 0 || rect.height <= 0) return null
    return clampAnnotationPoint(
      (clientX - rect.left) / rect.width,
      (clientY - rect.top) / rect.height
    )
  }

  function pointFromEvent(event: ReactPointerEvent<SVGSVGElement | SVGPathElement>) {
    return pointFromClient(event.clientX, event.clientY)
  }

  function handlePointerDown(event: ReactPointerEvent<SVGSVGElement>) {
    if (!enabled || !isPencilDrawingPointer(event.pointerType)) return
    if (event.pointerType === 'mouse' && event.button !== 0) return
    const point = pointFromEvent(event)
    if (!point) return

    if (tool === 'sticky') {
      event.preventDefault()
      onPlaceSticky(paragraphIndex, point.x, point.y)
      return
    }
    if (tool === 'eraser') return

    if (event.pointerType === 'pen') {
      event.currentTarget.style.touchAction = 'none'
    }
    event.preventDefault()
    drawingRef.current = true
    pointerIdRef.current = event.pointerId
    draftRef.current = [point]
    setDraft([point])
    try {
      event.currentTarget.setPointerCapture(event.pointerId)
    } catch {
      // Pointer capture can be unavailable for synthetic pointer events.
    }
  }

  function handlePointerMove(event: ReactPointerEvent<SVGSVGElement>) {
    if (!drawingRef.current || pointerIdRef.current !== event.pointerId) return
    if (!isPencilDrawingPointer(event.pointerType)) return
    const point = pointFromEvent(event)
    if (!point) return
    event.preventDefault()
    if (tool === 'circle') {
      const start = draftRef.current[0]
      if (!start) return
      const ellipse = ellipsePointsFromDrag(start, point)
      draftRef.current = ellipse
      setDraft(ellipse)
      return
    }

    const previous = draftRef.current.at(-1)
    if (!previous) return
    const native = event.nativeEvent
    const samples =
      typeof native.getCoalescedEvents === 'function'
        ? native.getCoalescedEvents()
        : [native]
    const next = [...draftRef.current]
    for (const sample of samples) {
      const samplePoint = pointFromClient(sample.clientX, sample.clientY)
      const last = next.at(-1)
      if (samplePoint && last && shouldAppendStrokePoint(last, samplePoint)) {
        next.push(samplePoint)
      }
    }
    if (next.length === draftRef.current.length) return
    draftRef.current = next
    setDraft(next)
  }

  function finishStroke(event: ReactPointerEvent<SVGSVGElement>) {
    if (!drawingRef.current || pointerIdRef.current !== event.pointerId) return
    try {
      event.currentTarget.releasePointerCapture(event.pointerId)
    } catch {
      // Ignore release failures when capture never started.
    }
    drawingRef.current = false
    pointerIdRef.current = null
    event.currentTarget.style.removeProperty('touch-action')
    const completed = draftRef.current
    draftRef.current = []
    setDraft([])
    const validStroke =
      tool === 'circle' ? completed.length >= 16 : completed.length >= 2
    if (validStroke && tool !== 'sticky' && tool !== 'eraser') {
      onCreateStroke(paragraphIndex, tool, color, completed)
    }
  }

  function cancelStroke() {
    drawingRef.current = false
    pointerIdRef.current = null
    draftRef.current = []
    setDraft([])
    surfaceRef.current?.style.removeProperty('touch-action')
  }

  return (
    <div
      className={`annotation-layer ${enabled ? 'is-enabled' : ''}`}
      data-paragraph-index={paragraphIndex}
    >
      <svg
        ref={surfaceRef}
        className={`annotation-surface ${enabled ? 'is-enabled' : ''}`}
        viewBox="0 0 1000 1000"
        preserveAspectRatio="none"
        aria-label={`第 ${paragraphIndex + 1} 段圈画区域`}
        onPointerDown={handlePointerDown}
        onPointerEnter={(event) => {
          if (enabled && event.pointerType === 'pen') {
            event.currentTarget.style.touchAction = 'none'
          }
        }}
        onPointerMove={handlePointerMove}
        onPointerUp={finishStroke}
        onPointerCancel={cancelStroke}
        onPointerLeave={() => {
          if (!drawingRef.current) {
            surfaceRef.current?.style.removeProperty('touch-action')
          }
        }}
        onLostPointerCapture={() => {
          if (drawingRef.current) cancelStroke()
        }}
      >
        {strokes.map((stroke) => (
          <g
            key={stroke.id}
            className="annotation-stroke"
            data-color={stroke.color}
            data-tool={stroke.tool}
          >
            <polyline
              className="annotation-stroke__hit"
              points={pointsAttribute(stroke.points)}
              fill="none"
              stroke="transparent"
              strokeWidth="26"
              strokeLinecap="round"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
              pointerEvents={enabled && tool === 'eraser' ? 'stroke' : 'none'}
              onPointerDown={(event) => {
                if (!enabled || tool !== 'eraser') return
                if (!isPencilDrawingPointer(event.pointerType)) return
                event.stopPropagation()
                event.preventDefault()
                onDeleteAnnotation(stroke)
              }}
            />
            <polyline
              className="annotation-stroke__visible"
              points={pointsAttribute(stroke.points)}
              fill="none"
              strokeWidth={stroke.tool === 'marker' ? 17 : 3.5}
              strokeLinecap="round"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
              pointerEvents="none"
            />
          </g>
        ))}
        {draft.length >= 2 && tool !== 'sticky' && tool !== 'eraser' && (
          <polyline
            className="annotation-stroke__draft"
            data-color={color}
            data-tool={tool}
            points={pointsAttribute(draft)}
            fill="none"
            strokeWidth={tool === 'marker' ? 17 : 3.5}
            strokeLinecap="round"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
            pointerEvents="none"
          />
        )}
      </svg>

      {stickies.map((annotation) => (
        <button
          key={annotation.id}
          type="button"
          className="annotation-pin"
          data-color={annotation.color}
          style={{
            left: `${annotation.x * 100}%`,
            top: `${annotation.y * 100}%`
          }}
          aria-label={`阅读标注：${annotation.text}`}
          title={annotation.text}
          onPointerDown={(event) => event.stopPropagation()}
          onClick={(event) => {
            event.stopPropagation()
            onOpenSticky(annotation)
          }}
        >
          <StickyNote size={15} />
        </button>
      ))}
    </div>
  )
}
