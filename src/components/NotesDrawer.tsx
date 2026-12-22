import { Check, LoaderCircle, Pencil, Plus, Trash2, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { Article, NoteAnchor, NoteRecord } from '../types'
import { deleteNote, saveNote } from '../lib/db'

interface NotesDrawerProps {
  open: boolean
  article: Article
  notes: NoteRecord[]
  initialAnchor: NoteAnchor | null
  onClose: () => void
  onDataChanged: () => Promise<void>
  showToast: (message: string) => void
}

function newId(): string {
  return globalThis.crypto?.randomUUID?.() ?? `note-${Date.now()}-${Math.random().toString(16).slice(2)}`
}

export function NotesDrawer({
  open,
  article,
  notes,
  initialAnchor,
  onClose,
  onDataChanged,
  showToast
}: NotesDrawerProps) {
  const [text, setText] = useState('')
  const [anchor, setAnchor] = useState<NoteAnchor>({
    paragraphIndex: 0,
    quote: article.title
  })
  const [editingId, setEditingId] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    if (!open) return
    setText('')
    setEditingId(null)
    setAnchor(
      initialAnchor ?? {
        paragraphIndex: 0,
        quote: article.title
      }
    )
    const timer = window.setTimeout(() => textareaRef.current?.focus(), 120)
    return () => window.clearTimeout(timer)
  }, [article.id, article.title, initialAnchor, open])

  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose, open])

  if (!open) return null

  async function handleSave() {
    const trimmed = text.trim()
    if (!trimmed) {
      showToast('请先写下笔记内容')
      textareaRef.current?.focus()
      return
    }
    setSaving(true)
    try {
      const existing = editingId ? notes.find((note) => note.id === editingId) : undefined
      const now = new Date().toISOString()
      await saveNote({
        id: existing?.id ?? newId(),
        articleId: article.id,
        anchor,
        text: trimmed,
        createdAt: existing?.createdAt ?? now,
        updatedAt: now
      })
      await onDataChanged()
      setText('')
      setEditingId(null)
      setAnchor({ paragraphIndex: 0, quote: article.title })
      showToast(existing ? '笔记已更新' : '笔记已保存到本机')
    } finally {
      setSaving(false)
    }
  }

  function beginEdit(note: NoteRecord) {
    setEditingId(note.id)
    setText(note.text)
    setAnchor(note.anchor)
    window.setTimeout(() => {
      textareaRef.current?.focus()
      textareaRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }, 30)
  }

  async function remove(note: NoteRecord) {
    if (!window.confirm('删除这条笔记？此操作无法撤销。')) return
    await deleteNote(note.id)
    await onDataChanged()
    if (editingId === note.id) {
      setEditingId(null)
      setText('')
    }
    showToast('笔记已删除')
  }

  return (
    <>
      <button type="button" className="drawer-backdrop" aria-label="关闭笔记" onClick={onClose} />
      <aside className="notes-drawer" role="dialog" aria-label="文章笔记">
        <header className="notes-drawer__header">
          <div>
            <p className="eyebrow">READING NOTES</p>
            <h2>我的笔记</h2>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="关闭笔记面板">
            <X size={21} />
          </button>
        </header>

        <div className="notes-drawer__scroll">
          <section className="note-editor">
            <div className="note-editor__anchor">
              <span>{editingId ? '正在修改' : anchor.word ? `定位到 “${anchor.word}”` : '笔记位置'}</span>
              <p>“{anchor.quote.slice(0, 150)}{anchor.quote.length > 150 ? '…' : ''}”</p>
            </div>
            <textarea
              ref={textareaRef}
              value={text}
              onChange={(event) => setText(event.target.value)}
              rows={5}
              maxLength={4000}
              placeholder="写下词义辨析、句型、背景知识，或你对这篇文章的想法…"
              aria-label="笔记内容"
            />
            <div className="note-editor__footer">
              <span>{text.length} / 4000</span>
              <div>
                {editingId && (
                  <button
                    type="button"
                    className="button button--ghost"
                    onClick={() => {
                      setEditingId(null)
                      setText('')
                      setAnchor({ paragraphIndex: 0, quote: article.title })
                    }}
                  >
                    取消修改
                  </button>
                )}
                <button
                  type="button"
                  className="button button--primary"
                  disabled={saving}
                  onClick={() => void handleSave()}
                >
                  {saving ? <LoaderCircle size={17} className="spin" /> : editingId ? <Check size={17} /> : <Plus size={17} />}
                  {editingId ? '保存修改' : '保存笔记'}
                </button>
              </div>
            </div>
          </section>

          <section className="notes-list">
            <div className="notes-list__heading">
              <h3>本文笔记</h3>
              <span>{notes.length} 条</span>
            </div>
            {notes.length ? (
              notes.map((note) => (
                <article key={note.id} className="note-card">
                  <div className="note-card__meta">
                    <span>第 {note.anchor.paragraphIndex + 1} 段{note.anchor.word ? ` · ${note.anchor.word}` : ''}</span>
                    <time dateTime={note.updatedAt}>
                      {new Date(note.updatedAt).toLocaleString('zh-CN', {
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit'
                      })}
                    </time>
                  </div>
                  <blockquote>“{note.anchor.quote}”</blockquote>
                  <p>{note.text}</p>
                  <div className="note-card__actions">
                    <button type="button" onClick={() => beginEdit(note)}>
                      <Pencil size={15} /> 修改
                    </button>
                    <button type="button" onClick={() => void remove(note)}>
                      <Trash2 size={15} /> 删除
                    </button>
                  </div>
                </article>
              ))
            ) : (
              <p className="notes-list__empty">还没有笔记。点文章中任意单词，再选择“记笔记”，即可把想法锚定在原句上。</p>
            )}
          </section>
        </div>
      </aside>
    </>
  )
}
