import type { AnnotationPoint } from '../types'

interface TouchEntry {
  startX: number
  startY: number
  moved: boolean
}

export type FingerTapHandler = (fingerCount: 2 | 3) => void

export class MultiFingerTapRecognizer {
  private active = new Map<number, TouchEntry>()
  private startTime = 0
  private maxFingers = 0
  private invalid = false

  constructor(
    private readonly onTap: FingerTapHandler,
    private readonly moveThreshold = 12,
    private readonly maxDuration = 600
  ) {}

  down(id: number, x: number, y: number, time: number): void {
    if (this.active.size === 0) {
      this.startTime = time
      this.maxFingers = 0
      this.invalid = false
    }
    this.active.set(id, { startX: x, startY: y, moved: false })
    this.maxFingers = Math.max(this.maxFingers, this.active.size)
    if (this.active.size > 3) this.invalid = true
  }

  move(id: number, x: number, y: number): void {
    const entry = this.active.get(id)
    if (!entry) return
    if (Math.hypot(x - entry.startX, y - entry.startY) > this.moveThreshold) {
      entry.moved = true
      this.invalid = true
    }
  }

  up(id: number, time: number): void {
    const entry = this.active.get(id)
    if (!entry) return
    if (entry.moved) this.invalid = true
    this.active.delete(id)
    if (this.active.size > 0) return

    const fingerCount = this.maxFingers
    const duration = time - this.startTime
    const recognized =
      !this.invalid &&
      duration >= 0 &&
      duration <= this.maxDuration &&
      (fingerCount === 2 || fingerCount === 3)
    this.reset()
    if (recognized) this.onTap(fingerCount as 2 | 3)
  }

  cancel(id: number): void {
    if (!this.active.has(id)) return
    this.active.delete(id)
    this.invalid = true
    if (this.active.size === 0) this.reset()
  }

  reset(): void {
    this.active.clear()
    this.startTime = 0
    this.maxFingers = 0
    this.invalid = false
  }
}

export function ellipsePointsFromDrag(
  start: AnnotationPoint,
  end: AnnotationPoint,
  segments = 48
): AnnotationPoint[] {
  const centerX = (start.x + end.x) / 2
  const centerY = (start.y + end.y) / 2
  const radiusX = Math.abs(end.x - start.x) / 2
  const radiusY = Math.abs(end.y - start.y) / 2
  if (radiusX < 0.002 || radiusY < 0.002) return [start, end]
  const points = Array.from({ length: segments + 1 }, (_, index) => {
    const angle = (Math.PI * 2 * index) / segments
    return {
      x: Math.min(1, Math.max(0, centerX + radiusX * Math.cos(angle))),
      y: Math.min(1, Math.max(0, centerY + radiusY * Math.sin(angle)))
    }
  })
  points[points.length - 1] = { ...points[0] }
  return points
}
