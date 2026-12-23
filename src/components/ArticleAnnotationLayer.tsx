import { StickyNote } from 'lucide-react'
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent
} from 'react'
import { ellipsePointsFromDrag } from '../lib/annotationGestures'
import {
  clampAnnotationPoint,
  isPencilDrawingPointer,
  shouldAppendPixelStrokePoint,
  type AnnotationDrawingTool
} from '../lib/annotations'
import type {
  AnnotationColor,
  AnnotationPoint,
  AnnotationRecord,
  AnnotationTool,
  StickyAnnotation,
  StrokeAnnotation
} from '../types'

interface ArticleAnnotationLayerProps {
  layoutKey: string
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

interface ParagraphBox {
  index: number
  left: number
  top: number
  width: number
  height: number
}

interface CanvasLayout {
  width: number
  height: number
  paragraphs: ParagraphBox[]
}

interface PixelPoint {
  x: number
  y: number
}

interface TouchPanState {
  lastTime: number
  velocity: number
  moved: boolean
  blocked: boolean
}

const EMPTY_LAYOUT: CanvasLayout = {
  width: 0,
  height: 0,
  paragraphs: []
}

function layoutsEqual(left: CanvasLayout, right: CanvasLayout): boolean {
  if (
    left.width !== right.width ||
    left.height !== right.height ||
    left.paragraphs.length !== right.paragraphs.length
  ) {
    return false
  }
  return left.paragraphs.every((box, index) => {
    const other = right.paragraphs[index]
    return (
      box.index === other.index &&
      box.left === other.left &&
      box.top === other.top &&
      box.width === other.width &&
      box.height === other.height
    )
  })
}

function nearestParagraph(
  paragraphs: ParagraphBox[],
  x: number,
  y: number
): ParagraphBox | null {
  let nearest: ParagraphBox | null = null
  let nearestDistance = Number.POSITIVE_INFINITY
  for (const box of paragraphs) {
    const dx = x < box.left ? box.left - x : x > box.left + box.width ? x - box.left - box.width : 0
    const dy = y < box.top ? box.top - y : y > box.top + box.height ? y - box.top - box.height : 0
    const distance = dx * dx + dy * dy
    if (distance < nearestDistance) {
      nearest = box
      nearestDistance = distance
    }
  }
  return nearest
}

function smoothPath(points: PixelPoint[]): string {
  if (points.length === 0) return ''
  const format = (value: number) => value.toFixed(2)
  if (points.length === 1) {
    return `M ${format(points[0].x)} ${format(points[0].y)}`
  }
  if (points.length === 2) {
    return `M ${format(points[0].x)} ${format(points[0].y)} L ${format(points[1].x)} ${format(points[1].y)}`
  }

  const commands = [`M ${format(points[0].x)} ${format(points[0].y)}`]
  for (let index = 0; index < points.length - 1; index += 1) {
    const before = points[index - 1] ?? points[index]
    const start = points[index]
    const end = points[index + 1]
    const after = points[index + 2] ?? end
    const controlOne = {
      x: start.x + (end.x - before.x) / 6,
      y: start.y + (end.y - before.y) / 6
    }
    const controlTwo = {
      x: end.x - (after.x - start.x) / 6,
      y: end.y - (after.y - start.y) / 6
    }
    commands.push(
      `C ${format(controlOne.x)} ${format(controlOne.y)} ${format(controlTwo.x)} ${format(controlTwo.y)} ${format(end.x)} ${format(end.y)}`
    )
  }
  return commands.join(' ')
}

export function ArticleAnnotationLayer({
  layoutKey,
  enabled,
  tool,
  color,
  annotations,
  onCreateStroke,
  onDeleteAnnotation,
  onPlaceSticky,
  onOpenSticky
}: ArticleAnnotationLayerProps) {
  const surfaceRef = useRef<SVGSVGElement>(null)
  const drawingRef = useRef(false)
  const pointerIdRef = useRef<number | null>(null)
  const draftRef = useRef<AnnotationPoint[]>([])
  const lastPixelRef = useRef<PixelPoint | null>(null)
  const circleStartRef = useRef<PixelPoint | null>(null)
  const activeTouchesRef = useRef(new Map<number, PixelPoint>())
  const touchPanRef = useRef<TouchPanState | null>(null)
  const momentumFrameRef = useRef<number | null>(null)
  const [layout, setLayout] = useState<CanvasLayout>(EMPTY_LAYOUT)
  const [draft, setDraft] = useState<AnnotationPoint[]>([])
  const [inputStatus, setInputStatus] = useState('')

  useEffect(() => {
    if (!enabled) {
      if (momentumFrameRef.current !== null) {
        window.cancelAnimationFrame(momentumFrameRef.current)
        momentumFrameRef.current = null
      }
      activeTouchesRef.current.clear()
      touchPanRef.current = null
    }
    return () => {
      if (momentumFrameRef.current !== null) {
        window.cancelAnimationFrame(momentumFrameRef.current)
        momentumFrameRef.current = null
      }
      activeTouchesRef.current.clear()
      touchPanRef.current = null
    }
  }, [enabled])

  useEffect(() => {
    if (!enabled) {
      setInputStatus('')
      return
    }
    const surface = surfaceRef.current
    const blockNativeTouchScroll = (event: TouchEvent) => {
      if (event.cancelable) event.preventDefault()
    }
    document.documentElement.classList.add('is-annotation-drawing')
    surface?.addEventListener('touchmove', blockNativeTouchScroll, {
      passive: false
    })
    setInputStatus('手写 v4 · 等待落笔')
    return () => {
      document.documentElement.classList.remove('is-annotation-drawing')
      surface?.removeEventListener('touchmove', blockNativeTouchScroll)
    }
  }, [enabled])

  useLayoutEffect(() => {
    const surface = surfaceRef.current
    if (!surface) return
    const body = surface.closest<HTMLElement>('.reader-body')
    if (!body) return

    let cancelled = false
    const measure = () => {
      if (cancelled) return
      const surfaceRect = surface.getBoundingClientRect()
      const paragraphs: ParagraphBox[] = []
      for (const paragraph of Array.from(
        body.querySelectorAll<HTMLElement>('.reader-paragraph')
      )) {
        const text = paragraph.querySelector<HTMLElement>('.reader-paragraph__text')
        const index = Number(paragraph.dataset.paragraphIndex)
        if (!text || !Number.isInteger(index)) continue
        const rect = text.getBoundingClientRect()
        paragraphs.push({
          index,
          left: rect.left - surfaceRect.left,
          top: rect.top - surfaceRect.top,
          width: rect.width,
          height: rect.height
        })
      }
      paragraphs.sort((left, right) => left.index - right.index)
      const next = {
        width: surfaceRect.width,
        height: surfaceRect.height,
        paragraphs
      }
      setLayout((current) => (layoutsEqual(current, next) ? current : next))
    }

    measure()
    const observer =
      typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    observer?.observe(body)
    for (const text of Array.from(
      body.querySelectorAll<HTMLElement>('.reader-paragraph__text')
    )) {
      observer?.observe(text)
    }
    window.addEventListener('resize', measure)
    void document.fonts?.ready.then(() => {
      if (!cancelled) measure()
    })
    return () => {
      cancelled = true
      observer?.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [layoutKey])

  const paragraphMap = new Map(
    layout.paragraphs.map((paragraph) => [paragraph.index, paragraph])
  )
  const strokes = annotations.filter(
    (annotation): annotation is StrokeAnnotation => annotation.type === 'stroke'
  )
  const stickies = annotations.filter(
    (annotation): annotation is StickyAnnotation => annotation.type === 'sticky'
  )
  const viewBox =
    layout.width > 0 && layout.height > 0
      ? `0 0 ${layout.width} ${layout.height}`
      : '0 0 1000 1000'

  function pixelFromStoredPoint(
    stroke: StrokeAnnotation,
    point: AnnotationPoint
  ): PixelPoint | null {
    const anchorIndex =
      stroke.coordinateSpace === 'article'
        ? point.anchorIndex ?? stroke.paragraphIndex
        : stroke.paragraphIndex
    const box = paragraphMap.get(anchorIndex)
    if (!box) return null
    return {
      x: box.left + point.x * box.width,
      y: box.top + point.y * box.height
    }
  }

  function pixelFromDraftPoint(point: AnnotationPoint): PixelPoint | null {
    if (point.anchorIndex === undefined) return null
    const box = paragraphMap.get(point.anchorIndex)
    if (!box) return null
    return {
      x: box.left + point.x * box.width,
      y: box.top + point.y * box.height
    }
  }

  function anchoredPointFromCanvas(
    canvasX: number,
    canvasY: number
  ): AnnotationPoint | null {
    const box = nearestParagraph(layout.paragraphs, canvasX, canvasY)
    if (!box) return null
    return {
      x: (canvasX - box.left) / box.width,
      y: (canvasY - box.top) / box.height,
      anchorIndex: box.index
    }
  }

  function sampleFromClient(
    clientX: number,
    clientY: number,
    surfaceRect: DOMRect
  ): { point: AnnotationPoint; pixel: PixelPoint } | null {
    const pixel = {
      x: clientX - surfaceRect.left,
      y: clientY - surfaceRect.top
    }
    const point = anchoredPointFromCanvas(pixel.x, pixel.y)
    return point ? { point, pixel } : null
  }

  function stopMomentum() {
    if (momentumFrameRef.current === null) return
    window.cancelAnimationFrame(momentumFrameRef.current)
    momentumFrameRef.current = null
  }

  function startMomentum(velocity: number) {
    stopMomentum()
    let nextVelocity = Math.max(-2.2, Math.min(2.2, velocity))
    if (Math.abs(nextVelocity) < 0.08) return
    let lastTime = performance.now()
    const step = (time: number) => {
      if (!enabled) {
        momentumFrameRef.current = null
        return
      }
      const elapsed = Math.min(24, Math.max(1, time - lastTime))
      lastTime = time
      window.scrollBy({
        top: nextVelocity * elapsed,
        left: 0,
        behavior: 'instant'
      })
      nextVelocity *= Math.pow(0.94, elapsed / 16.67)
      if (Math.abs(nextVelocity) < 0.025) {
        momentumFrameRef.current = null
        return
      }
      momentumFrameRef.current = window.requestAnimationFrame(step)
    }
    momentumFrameRef.current = window.requestAnimationFrame(step)
  }

  function clearTouchPan() {
    activeTouchesRef.current.clear()
    touchPanRef.current = null
  }

  function beginTouchPan(event: ReactPointerEvent<SVGSVGElement>) {
    // A resting palm must never move the page while the Pencil is drawing.
    if (drawingRef.current) return
    setInputStatus(`触摸输入 · ${event.pointerType}`)
    stopMomentum()
    const touches = activeTouchesRef.current
    touches.set(event.pointerId, {
      x: event.clientX,
      y: event.clientY
    })
    if (touches.size === 1) {
      touchPanRef.current = {
        lastTime: event.timeStamp || performance.now(),
        velocity: 0,
        moved: false,
        blocked: false
      }
    } else if (touchPanRef.current) {
      touchPanRef.current.blocked = true
      touchPanRef.current.velocity = 0
    }
    try {
      event.currentTarget.setPointerCapture(event.pointerId)
    } catch {
      // Synthetic pointer events cannot always be captured.
    }
  }

  function moveTouchPan(event: ReactPointerEvent<SVGSVGElement>) {
    const touches = activeTouchesRef.current
    const previous = touches.get(event.pointerId)
    if (!previous) return
    const time = event.timeStamp || performance.now()
    touches.set(event.pointerId, {
      x: event.clientX,
      y: event.clientY
    })
    const pan = touchPanRef.current
    if (
      !pan ||
      pan.blocked ||
      touches.size !== 1 ||
      drawingRef.current
    ) {
      return
    }
    const deltaY = previous.y - event.clientY
    if (Math.abs(deltaY) < 0.01) return
    event.preventDefault()
    window.scrollBy({ top: deltaY, left: 0, behavior: 'instant' })
    const elapsed = Math.max(1, time - pan.lastTime)
    const instantVelocity = deltaY / elapsed
    pan.velocity = pan.velocity * 0.62 + instantVelocity * 0.38
    pan.lastTime = time
    if (Math.abs(deltaY) > 0.25) pan.moved = true
  }

  function endTouchPan(
    event: ReactPointerEvent<SVGSVGElement>,
    allowMomentum: boolean
  ) {
    const touches = activeTouchesRef.current
    if (!touches.has(event.pointerId)) return
    const pan = touchPanRef.current
    const wasSinglePan =
      touches.size === 1 && Boolean(pan) && !pan?.blocked
    const momentum = pan?.velocity ?? 0
    const moved = pan?.moved ?? false
    touches.delete(event.pointerId)
    if (touches.size === 0) {
      touchPanRef.current = null
      if (wasSinglePan && allowMomentum && moved) {
        startMomentum(momentum)
      }
      return
    }
    if (pan) {
      pan.blocked = true
      pan.velocity = 0
      pan.moved = false
    }
  }

  function handlePointerDown(event: ReactPointerEvent<SVGSVGElement>) {
    if (!enabled) return
    if (event.pointerType === 'touch') {
      beginTouchPan(event)
      return
    }
    if (!isPencilDrawingPointer(event.pointerType)) return
    if (event.pointerType === 'mouse' && event.button !== 0) return
    stopMomentum()
    if (activeTouchesRef.current.size > 0) clearTouchPan()
    if (layout.paragraphs.length === 0 || layout.width <= 0 || layout.height <= 0) {
      return
    }
    const surfaceRect = event.currentTarget.getBoundingClientRect()
    const sampled = sampleFromClient(event.clientX, event.clientY, surfaceRect)
    if (!sampled) return

    if (tool === 'sticky') {
      event.preventDefault()
      setInputStatus('文字定位')
      const box = nearestParagraph(
        layout.paragraphs,
        sampled.pixel.x,
        sampled.pixel.y
      )
      if (!box) return
      const local = clampAnnotationPoint(
        (sampled.pixel.x - box.left) / box.width,
        (sampled.pixel.y - box.top) / box.height
      )
      onPlaceSticky(box.index, local.x, local.y)
      return
    }
    if (tool === 'eraser' || drawingRef.current) return

    event.preventDefault()
    setInputStatus(`落笔 · ${event.pointerType}`)
    drawingRef.current = true
    pointerIdRef.current = event.pointerId
    draftRef.current = [sampled.point]
    lastPixelRef.current = sampled.pixel
    circleStartRef.current = sampled.pixel
    setDraft([sampled.point])
    try {
      event.currentTarget.setPointerCapture(event.pointerId)
    } catch {
      // Synthetic pointer events cannot always be captured.
    }
  }

  function handlePointerMove(event: ReactPointerEvent<SVGSVGElement>) {
    if (event.pointerType === 'touch') {
      moveTouchPan(event)
      return
    }
    if (!drawingRef.current || pointerIdRef.current !== event.pointerId) return
    event.preventDefault()
    const surfaceRect = event.currentTarget.getBoundingClientRect()

    if (tool === 'circle') {
      const start = circleStartRef.current
      if (!start || layout.width <= 0 || layout.height <= 0) return
      const normalizedStart = {
        x: start.x / layout.width,
        y: start.y / layout.height
      }
      const normalizedEnd = {
        x: (event.clientX - surfaceRect.left) / layout.width,
        y: (event.clientY - surfaceRect.top) / layout.height
      }
      const ellipse = ellipsePointsFromDrag(normalizedStart, normalizedEnd)
      const anchored = ellipse
        .map((point) =>
          anchoredPointFromCanvas(point.x * layout.width, point.y * layout.height)
        )
        .filter((point): point is AnnotationPoint => point !== null)
      if (anchored.length < 2) return
      draftRef.current = anchored
      setDraft(anchored)
      setInputStatus(`绘制中 · ${anchored.length} 点`)
      return
    }

    const native = event.nativeEvent
    let coalesced: PointerEvent[] = []
    try {
      if (typeof native.getCoalescedEvents === 'function') {
        coalesced = native.getCoalescedEvents()
      }
    } catch {
      // Some embedded Safari builds expose this method but reject the call.
    }
    const samples = coalesced.length > 0 ? coalesced : [native]
    const next = [...draftRef.current]
    const lastPixel = lastPixelRef.current
    let previousPixel = lastPixel
    for (const sample of samples) {
      const mapped = sampleFromClient(sample.clientX, sample.clientY, surfaceRect)
      if (!mapped) continue
      if (
        previousPixel &&
        !shouldAppendPixelStrokePoint(previousPixel, mapped.pixel)
      ) {
        continue
      }
      next.push(mapped.point)
      previousPixel = mapped.pixel
    }
    if (next.length === draftRef.current.length) return
    draftRef.current = next
    lastPixelRef.current = previousPixel
    setDraft(next)
    setInputStatus(`绘制中 · ${event.pointerType} · ${next.length} 点`)
  }

  function resetDrawing() {
    drawingRef.current = false
    pointerIdRef.current = null
    draftRef.current = []
    lastPixelRef.current = null
    circleStartRef.current = null
    setDraft([])
  }

  function finishStroke(event: ReactPointerEvent<SVGSVGElement>) {
    if (!drawingRef.current || pointerIdRef.current !== event.pointerId) return
    const surface = event.currentTarget
    const completed = draftRef.current
    resetDrawing()
    try {
      surface.releasePointerCapture(event.pointerId)
    } catch {
      // Ignore release failures when capture never started.
    }
    const validStroke =
      tool === 'circle' ? completed.length >= 16 : completed.length >= 2
    if (validStroke && tool !== 'sticky' && tool !== 'eraser' && completed[0]) {
      setInputStatus(`笔迹完成 · ${completed.length} 点`)
      onCreateStroke(
        completed[0].anchorIndex ?? 0,
        tool,
        color,
        completed
      )
    }
  }

  function handlePointerUp(event: ReactPointerEvent<SVGSVGElement>) {
    if (event.pointerType === 'touch') {
      endTouchPan(event, true)
      return
    }
    finishStroke(event)
  }

  function handlePointerCancel(event: ReactPointerEvent<SVGSVGElement>) {
    if (event.pointerType === 'touch') {
      endTouchPan(event, false)
      return
    }
    if (drawingRef.current) {
      setInputStatus(
        `系统取消 · ${event.pointerType} · ${draftRef.current.length} 点`
      )
      resetDrawing()
    }
  }

  const draftPixels = draft
    .map(pixelFromDraftPoint)
    .filter((point): point is PixelPoint => point !== null)

  return (
    <div
      className="article-annotation-layer"
      data-annotation-layer="article"
      aria-label="全文圈画层"
    >
      <svg
        ref={surfaceRef}
        className={`article-annotation-surface ${enabled ? 'is-enabled' : ''}`}
        data-tool={enabled ? tool : 'view'}
        data-input-revision="v4"
        viewBox={viewBox}
        preserveAspectRatio="none"
        aria-label="全文自由圈画区域"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        onLostPointerCapture={() => {
          if (drawingRef.current) {
            setInputStatus(
              `捕获中断 · ${draftRef.current.length} 点`
            )
            resetDrawing()
          }
        }}
      >
        {strokes.map((stroke) => {
          const pixels = stroke.points
            .map((point) => pixelFromStoredPoint(stroke, point))
            .filter((point): point is PixelPoint => point !== null)
          if (pixels.length < 2) return null
          const path = smoothPath(pixels)
          return (
            <g
              key={stroke.id}
              className="annotation-stroke"
              data-color={stroke.color}
              data-tool={stroke.tool}
              data-coordinate-space={stroke.coordinateSpace ?? 'paragraph'}
            >
              <path
                className="annotation-stroke__hit"
                d={path}
                fill="none"
                stroke="transparent"
                strokeWidth="28"
                strokeLinecap="round"
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
                pointerEvents={enabled && tool === 'eraser' ? 'stroke' : 'none'}
                onPointerDown={(event) => {
                  if (!enabled || tool !== 'eraser') return
                  if (!isPencilDrawingPointer(event.pointerType)) return
                  if (event.pointerType === 'mouse' && event.button !== 0) return
                  event.stopPropagation()
                  event.preventDefault()
                  onDeleteAnnotation(stroke)
                }}
              />
              <path
                className="annotation-stroke__visible"
                d={path}
                fill="none"
                strokeWidth={stroke.tool === 'marker' ? 17 : 3.5}
                strokeLinecap="round"
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
                pointerEvents="none"
              />
            </g>
          )
        })}
        {draftPixels.length >= 2 && tool !== 'sticky' && tool !== 'eraser' && (
          <path
            className="annotation-stroke__draft"
            data-color={color}
            data-tool={tool}
            d={smoothPath(draftPixels)}
            fill="none"
            strokeWidth={tool === 'marker' ? 17 : 3.5}
            strokeLinecap="round"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
            pointerEvents="none"
          />
        )}
      </svg>

      {stickies.map((annotation) => {
        const box = paragraphMap.get(annotation.paragraphIndex)
        if (!box) return null
        return (
          <button
            key={annotation.id}
            type="button"
            className="annotation-pin"
            data-color={annotation.color}
            style={{
              left: `${box.left + annotation.x * box.width}px`,
              top: `${box.top + annotation.y * box.height}px`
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
        )
      })}
      {enabled && inputStatus && (
        <div className="annotation-input-status" aria-live="polite">
          {inputStatus}
        </div>
      )}
    </div>
  )
}
