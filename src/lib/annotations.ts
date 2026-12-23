import type {
  AnnotationColor,
  AnnotationPoint,
  AnnotationTool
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
