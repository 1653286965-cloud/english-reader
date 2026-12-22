import { useEffect, useRef } from 'react'
import { MultiFingerTapRecognizer } from '../lib/annotationGestures'

interface AnnotationGestureOptions {
  enabled: boolean
  onUndo: () => void
  onRedo: () => void
}

export function useAnnotationGestures({
  enabled,
  onUndo,
  onRedo
}: AnnotationGestureOptions): void {
  const onUndoRef = useRef(onUndo)
  const onRedoRef = useRef(onRedo)
  onUndoRef.current = onUndo
  onRedoRef.current = onRedo

  useEffect(() => {
    if (!enabled) return
    const recognizer = new MultiFingerTapRecognizer((fingerCount) => {
      if (fingerCount === 2) onUndoRef.current()
      else onRedoRef.current()
    })

    const onPointerDown = (event: PointerEvent) => {
      if (event.pointerType === 'touch') {
        recognizer.down(event.pointerId, event.clientX, event.clientY, event.timeStamp)
      }
    }
    const onPointerMove = (event: PointerEvent) => {
      if (event.pointerType === 'touch') {
        recognizer.move(event.pointerId, event.clientX, event.clientY)
      }
    }
    const onPointerUp = (event: PointerEvent) => {
      if (event.pointerType === 'touch') recognizer.up(event.pointerId, event.timeStamp)
    }
    const onPointerCancel = (event: PointerEvent) => {
      if (event.pointerType === 'touch') recognizer.cancel(event.pointerId)
    }

    window.addEventListener('pointerdown', onPointerDown, { passive: true })
    window.addEventListener('pointermove', onPointerMove, { passive: true })
    window.addEventListener('pointerup', onPointerUp, { passive: true })
    window.addEventListener('pointercancel', onPointerCancel, { passive: true })
    return () => {
      window.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('pointerup', onPointerUp)
      window.removeEventListener('pointercancel', onPointerCancel)
      recognizer.reset()
    }
  }, [enabled])
}
