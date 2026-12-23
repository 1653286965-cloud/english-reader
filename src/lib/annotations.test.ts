import { describe, expect, it } from 'vitest'
import {
  clampAnnotationPoint,
  isPencilDrawingPointer,
  shouldAppendPixelStrokePoint,
  shouldAppendStrokePoint
} from './annotations'

describe('annotation input helpers', () => {
  it('accepts Apple Pencil and mouse input but never finger touch', () => {
    expect(isPencilDrawingPointer('pen')).toBe(true)
    expect(isPencilDrawingPointer('mouse')).toBe(true)
    expect(isPencilDrawingPointer('touch')).toBe(false)
    expect(isPencilDrawingPointer('')).toBe(false)
  })

  it('clamps normalized coordinates inside the paragraph drawing surface', () => {
    expect(clampAnnotationPoint(-0.2, 1.7)).toEqual({ x: 0, y: 1 })
    expect(clampAnnotationPoint(0.42, 0.68)).toEqual({ x: 0.42, y: 0.68 })
  })

  it('skips tiny pointer moves that would create noisy stroke points', () => {
    expect(
      shouldAppendStrokePoint(
        [
          { x: 0.1, y: 0.1 },
          { x: 0.2, y: 0.1 }
        ].at(-1)!,
        { x: 0.201, y: 0.101 }
      )
    ).toBe(false)
    expect(
      shouldAppendStrokePoint({ x: 0.2, y: 0.1 }, { x: 0.24, y: 0.16 })
    ).toBe(true)
  })

  it('uses a pixel-distance threshold for article-wide strokes', () => {
    expect(
      shouldAppendPixelStrokePoint({ x: 100, y: 100 }, { x: 100.4, y: 100.3 })
    ).toBe(false)
    expect(
      shouldAppendPixelStrokePoint({ x: 100, y: 100 }, { x: 101.2, y: 100.6 })
    ).toBe(true)
  })
})
