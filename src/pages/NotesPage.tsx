import { NotebookPen, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { EmptyState, LoadingState } from '../components/States'
import { useApp } from '../context/AppContext'
import { deleteNote } from '../lib/db'

export function NotesPage() {
  const { notes, articles, loading, refreshUserData, showToast } = useApp()
  const [query, setQuery] = useState('')
  const filtered = useMemo(() => {
    const keyword = query.trim().toLowerCase()
    return notes
      .filter((note) =>
        !keyword
          ? true
          : `${note.text} ${note.anchor.quote} ${note.anchor.word ?? ''}`
              .toLowerCase()
              .includes(keyword)
      )
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  }, [notes, query])

  async function remove(id: string) {
    if (!window.confirm('删除这条笔记？此操作无法撤销。')) return
    await deleteNote(id)
    await refreshUserData()
    showToast('笔记已删除')
  }

  if (loading) return <LoadingState />

  return (
    <div className="page notes-page">
      <header className="page-heading page-heading--split">
        <div>
          <p className="eyebrow">READING JOURNAL</p>
          <h1>阅读笔记</h1>
          <p>每条笔记都保留原句锚点。点击文章标题可以回到原文，在阅读页还能继续修改。</p>
        </div>
        <div className="library-count">
          <strong>{notes.length}</strong>
          <span>条本机笔记</span>
        </div>
      </header>

      {notes.length > 0 && (
        <label className="search-field notes-search">
          <NotebookPen size={18} />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="搜索笔记内容、原句或单词…"
            aria-label="搜索笔记"
          />
        </label>
      )}

      {filtered.length ? (
        <div className="journal-list">
          {filtered.map((note) => {
            const article = articles.find((item) => item.id === note.articleId)
            return (
              <article className="journal-card" key={note.id}>
                <div className="journal-card__spine" aria-hidden="true" />
                <header>
                  <div>
                    <span>
                      第 {note.anchor.paragraphIndex + 1} 段
                      {note.anchor.word ? ` · ${note.anchor.word}` : ' · 全文笔记'}
                    </span>
                    <time dateTime={note.updatedAt}>
                      {new Date(note.updatedAt).toLocaleString('zh-CN', {
                        year: 'numeric',
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit'
                      })}
                    </time>
                  </div>
                  <button
                    type="button"
                    className="icon-button danger-button"
                    aria-label="删除笔记"
                    onClick={() => void remove(note.id)}
                  >
                    <Trash2 size={17} />
                  </button>
                </header>
                <blockquote>“{note.anchor.quote}”</blockquote>
                <p>{note.text}</p>
                <footer>
                  {article ? (
                    <Link to={`/read/${article.id}`} className="text-link">
                      {article.title} →
                    </Link>
                  ) : (
                    <span className="muted-line">原文章已不在本机文章库</span>
                  )}
                </footer>
              </article>
            )
          })}
        </div>
      ) : (
        <EmptyState
          icon={<NotebookPen size={30} />}
          title={notes.length ? '没有找到匹配的笔记' : '还没有阅读笔记'}
          action={
            notes.length ? (
              <button type="button" className="button button--primary" onClick={() => setQuery('')}>
                清除搜索
              </button>
            ) : (
              <Link to="/library" className="button button--primary">
                去读一篇文章
              </Link>
            )
          }
        >
          {notes.length
            ? '换一个关键词试试。'
            : '打开阅读页后点击“笔记”，可以保存全文想法，也可以点一个单词把笔记锚定在原句上。'}
        </EmptyState>
      )}
    </div>
  )
}
