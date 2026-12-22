import { MessageSquareText, Save, Trash2, X } from 'lucide-react'
import {
  useEffect,
  useRef,
  useState,
  type CSSProperties
} from 'react'
import type {
  AnnotationColor,
  StickyAnnotation
} from '../types'
import { ANNOTATION_COLORS } from '../lib/annotations'

export interface AnnotationComposerTarget {
  paragraphIndex: number
  x: number
  y: number
  existing?: StickyAnnotation
}

interface AnnotationComposerProps {
  target: AnnotationComposerTarget | null
  initialColor: AnnotationColor
  onClose: () => void
  onSave: (target: AnnotationComposerTarget, text: string, color: AnnotationColor) => void
  onDelete: (annotation: StickyAnnotation) => void
}

export function AnnotationComposer({
  target,
  initialColor,
  onClose,
  onSave,
  onDelete
}: AnnotationComposerProps) {
  const [text, setText] = useState('')
  const [color, setColor] = useState<AnnotationColor>(initialColor)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const onCloseRef = useRef(onClose)

  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])

  useEffect(() => {
    if (!target) return
    setText(target.existing?.text ?? '')
    setColor(target.existing?.color ?? initialColor)
    const timer = window.setTimeout(() => textareaRef.current?.focus(), 100)
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCloseRef.current()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [initialColor, target])

  if (!target) return null
  const editing = Boolean(target.existing)
  const trimmed = text.trim()

  return (
    <>
      <button
        type="button"
        className="annotation-composer-backdrop"
        aria-label="关闭文字标注"
        onClick={onClose}
      />
      <aside
        className="annotation-composer"
        role="dialog"
        aria-label={editing ? '编辑阅读标注' : '添加阅读标注'}
      >
        <header>
          <span className="annotation-composer__icon">
            <MessageSquareText size={19} />
          </span>
          <div>
            <p className="eyebrow">APPLE PENCIL ANNOTATION</p>
            <h2>{editing ? '编辑标注' : '添加文字标注'}</h2>
            <span>定位在第 {target.paragraphIndex + 1} 段</span>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="关闭标注编辑器">
            <X size={20} />
          </button>
        </header>

        <textarea
          ref={textareaRef}
          value={text}
          onChange={(event) => setText(event.target.value)}
          rows={5}
          maxLength={2000}
          aria-label="标注内容"
          placeholder="写下词义、句意、背景知识，或圈画时想到的问题…"
        />

        <div className="annotation-color-row" aria-label="标注颜色">
          {(Object.keys(ANNOTATION_COLORS) as AnnotationColor[]).map((value) => (
            <button
              key={value}
              type="button"
              className={color === value ? 'is-active' : ''}
              style={{ '--swatch': ANNOTATION_COLORS[value].value } as CSSProperties}
              aria-label={`使用${ANNOTATION_COLORS[value].label}标注`}
              aria-pressed={color === value}
              onClick={() => setColor(value)}
            />
          ))}
          <span>{ANNOTATION_COLORS[color].label}</span>
        </div>

        <footer>
          {target.existing && (
            <button
              type="button"
              className="button button--ghost danger-button"
              onClick={() => onDelete(target.existing!)}
            >
              <Trash2 size={16} /> 删除标注
            </button>
          )}
          <span className="annotation-composer__spacer" />
          <button type="button" className="button button--soft" onClick={onClose}>
            取消
          </button>
          <button
            type="button"
            className="button button--primary"
            disabled={!trimmed}
            onClick={() => onSave(target, trimmed, color)}
          >
            <Save size={16} /> 保存标注
          </button>
        </footer>
      </aside>
    </>
  )
}
