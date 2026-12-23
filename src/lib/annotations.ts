import type {
  AnnotationColor,
  AnnotationPoint,
  AnnotationTool,
  StrokeAnnotation
} from '../types'

export const ANNOTATION_COLORS: Record<
  AnnotationColor,
  { label: string; value: string }
> = {
  coral: { label: '珊瑚红', value: '#e05252' },
  blue: { label: '湖水蓝', value: '#2878c8' },
  green: { label: '松石绿', value: '#238765' },
  amber: { label: '琥珀黄', value: '#d89516' }
}

export type AnnotationDrawingTool = AnnotationTool | 'sticky' | 'eraser'

export const DEFAULT_ANNOTATION_WIDTH = 3.5
export const MIN_ANNOTATION_WIDTH = 1
export const MAX_ANNOTATION_WIDTH = 10
export const ANNOTATION_WIDTH_STEP = 0.5

export function normalizeAnnotationWidth(value: unknown): number {
  const numberValue =
    typeof value === 'number'
      ? value
      : typeof value === 'string' && value.trim()
        ? Number(value)
        : Number.NaN
  if (!Number.isFinite(numberValue)) return DEFAULT_ANNOTATION_WIDTH
  const clamped = Math.min(
    MAX_ANNOTATION_WIDTH,
    Math.max(MIN_ANNOTATION_WIDTH, numberValue)
  )
  return (
    Math.round(clamped / ANNOTATION_WIDTH_STEP) * ANNOTATION_WIDTH_STEP
  )
}

export function getToolStrokeWidth(
  tool: AnnotationTool,
  brushWidth: number
): number {
  const width = normalizeAnnotationWidth(brushWidth)
  if (tool === 'marker') return Math.round((width * 4 + 3) * 10) / 10
  return width
}

export function getStoredStrokeWidth(
  stroke: Pick<StrokeAnnotation, 'tool' | 'width'>
): number {
  if (
    typeof stroke.width === 'number' &&
    Number.isFinite(stroke.width) &&
    stroke.width >= 0.5 &&
    stroke.width <= 64
  ) {
    return Math.round(stroke.width * 10) / 10
  }
  return stroke.tool === 'marker' ? 17 : 3.5
}

export function isPencilDrawingPointer(pointerType: string): boolean {
  return pointerType === 'pen' || pointerType === 'mouse'
}

export function clampAnnotationPoint(x: number, y: number): AnnotationPoint {
  return {
    x: Math.min(1, Math.max(0, x)),
    y: Math.min(1, Math.max(0, y))
  }
}

export function shouldAppendStrokePoint(
  previous: AnnotationPoint,
  next: AnnotationPoint
): boolean {
  const dx = next.x - previous.x
  const dy = next.y - previous.y
  return Math.hypot(dx, dy) >= 0.006
}

export function shouldAppendPixelStrokePoint(
  previous: AnnotationPoint,
  next: AnnotationPoint,
  minDistance = 0.7
): boolean {
  return Math.hypot(next.x - previous.x, next.y - previous.y) >= minDistance
}
