import { describe, expect, it, vi } from 'vitest'
import {
  MultiFingerTapRecognizer,
  ellipsePointsFromDrag
} from './annotationGestures'

describe('multi-finger annotation gestures', () => {
  it('recognizes a quick two-finger tap as undo', () => {
    const onTap = vi.fn()
    const recognizer = new MultiFingerTapRecognizer(onTap)

    recognizer.down(1, 100, 100, 1000)
    recognizer.down(2, 150, 100, 1010)
    recognizer.up(1, 1080)
    recognizer.up(2, 1090)

    expect(onTap).toHaveBeenCalledTimes(1)
    expect(onTap).toHaveBeenCalledWith(2)
  })

  it('recognizes a quick three-finger tap as redo independently', () => {
    const onTap = vi.fn()
    const recognizer = new MultiFingerTapRecognizer(onTap)

    recognizer.down(1, 100, 100, 2000)
    recognizer.down(2, 150, 100, 2005)
    recognizer.down(3, 200, 100, 2010)
    recognizer.up(1, 2090)
    recognizer.up(2, 2095)
    recognizer.up(3, 2100)

    expect(onTap).toHaveBeenCalledWith(3)
  })

  it('does not undo during scrolling, pinching or a long press', () => {
    const onTap = vi.fn()
    const scrolling = new MultiFingerTapRecognizer(onTap)
    scrolling.down(1, 100, 100, 0)
    scrolling.down(2, 160, 100, 10)
    scrolling.move(1, 100, 160)
    scrolling.up(1, 90)
    scrolling.up(2, 95)

    const longPress = new MultiFingerTapRecognizer(onTap)
    longPress.down(1, 100, 100, 0)
    longPress.down(2, 150, 100, 10)
    longPress.up(1, 800)
    longPress.up(2, 810)

    expect(onTap).not.toHaveBeenCalled()
  })
})

describe('automatic circle tool geometry', () => {
  it('turns a diagonal Apple Pencil drag into a closed smooth ellipse', () => {
    const points = ellipsePointsFromDrag(
      { x: 0.2, y: 0.25 },
      { x: 0.7, y: 0.75 }
    )

    expect(points.length).toBeGreaterThanOrEqual(32)
    expect(points[0]).toEqual(points.at(-1))
    expect(Math.min(...points.map((point) => point.x))).toBeCloseTo(0.2, 5)
    expect(Math.max(...points.map((point) => point.x))).toBeCloseTo(0.7, 5)
    expect(Math.min(...points.map((point) => point.y))).toBeCloseTo(0.25, 5)
    expect(Math.max(...points.map((point) => point.y))).toBeCloseTo(0.75, 5)
  })
})
