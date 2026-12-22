import {
  BookOpenCheck,
  Check,
  ExternalLink,
  RotateCcw,
  Search,
  Sparkles,
  Trash2
} from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { EmptyState, LoadingState } from '../components/States'
import { useApp } from '../context/AppContext'
import {
  removeVocabulary,
  updateVocabulary
} from '../lib/db'

type Filter = 'all' | 'learning' | 'mastered'

export function VocabularyPage() {
  const { vocabulary, loading, refreshUserData, showToast } = useApp()
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<Filter>('all')

  const filtered = useMemo(() => {
    const keyword = query.trim().toLowerCase()
    return vocabulary.filter((entry) => {
      if (filter === 'learning' && entry.mastered) return false
      if (filter === 'mastered' && !entry.mastered) return false
      if (!keyword) return true
      return [
        entry.word,
        entry.definitionZh,
        entry.contextualMeaning,
        entry.articleTitle,
        entry.sentence
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(keyword)
    })
  }, [filter, query, vocabulary])

  async function toggle(entryId: string, mastered: boolean) {
    await updateVocabulary(entryId, { mastered: !mastered })
    await refreshUserData()
    showToast(mastered ? '已移回待复习' : '已标记为掌握')
  }

  async function remove(entryId: string, word: string) {
    if (!window.confirm(`从生词本删除 “${word}”？查询历史也会一并移除。`)) return
    await removeVocabulary(entryId)
    await refreshUserData()
    showToast('已从生词本移除')
  }

  if (loading) return <LoadingState />
  const totalLookups = vocabulary.reduce((sum, entry) => sum + entry.lookupCount, 0)
  const masteredCount = vocabulary.filter((entry) => entry.mastered).length

  return (
    <div className="page vocabulary-page">
      <header className="page-heading page-heading--split">
        <div>
          <p className="eyebrow">VOCABULARY NOTEBOOK</p>
          <h1>生词本</h1>
          <p>每次点词都会自动记入并累计查询次数。这里只在本机保存，不参加任何排名或打卡。</p>
        </div>
        <div className="vocab-stats">
          <div>
            <strong>{vocabulary.length}</strong>
            <span>收录词条</span>
          </div>
          <div>
            <strong>{vocabulary.length - masteredCount}</strong>
            <span>待复习</span>
          </div>
          <div>
            <strong>{totalLookups}</strong>
            <span>累计查询</span>
          </div>
        </div>
      </header>

      <div className="vocab-toolbar">
        <label className="search-field">
          <Search size={18} />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="搜索单词、释义或原文语境…"
            aria-label="搜索生词本"
          />
        </label>
        <div className="segmented-filter" aria-label="按掌握状态筛选">
          {(
            [
              ['all', '全部'],
              ['learning', '待复习'],
              ['mastered', '已掌握']
            ] as Array<[Filter, string]>
          ).map(([value, label]) => (
            <button
              type="button"
              key={value}
              className={filter === value ? 'is-active' : ''}
              onClick={() => setFilter(value)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {filtered.length ? (
        <div className="vocab-list">
          {filtered.map((entry) => (
            <article className={`vocab-card ${entry.mastered ? 'is-mastered' : ''}`} key={entry.id}>
              <header className="vocab-card__heading">
                <div>
                  <h2>{entry.displayWord}</h2>
                  {entry.phonetic && <span className="phonetic">{entry.phonetic}</span>}
                </div>
                <div className="vocab-card__count">
                  <span>查询</span>
                  <strong>{entry.lookupCount}</strong>
                  <span>次</span>
                </div>
              </header>
              <p className="vocab-card__definition">{entry.definitionZh}</p>
              {entry.contextualMeaning && (
                <div className="vocab-context-note">
                  <Sparkles size={15} />
                  <p>
                    <strong>本文语境：</strong>
                    {entry.contextualMeaning}
                  </p>
                </div>
              )}
              <blockquote>
                “{entry.sentence}”
                <cite>
                  {entry.articleTitle} · 第 {entry.lookupCount} 次查询于{' '}
                  {new Date(entry.lastSeenAt).toLocaleDateString('zh-CN')}
                </cite>
              </blockquote>
              <footer className="vocab-card__footer">
                <Link to={`/read/${entry.articleId}`} className="text-link">
                  回到原文 <ExternalLink size={14} />
                </Link>
                <div>
                  <button
                    type="button"
                    className={`button button--small ${entry.mastered ? '' : 'button--soft'}`}
                    onClick={() => void toggle(entry.id, entry.mastered)}
                  >
                    {entry.mastered ? <RotateCcw size={15} /> : <Check size={15} />}
                    {entry.mastered ? '移回待复习' : '标记已掌握'}
                  </button>
                  <button
                    type="button"
                    className="icon-button danger-button"
                    onClick={() => void remove(entry.id, entry.displayWord)}
                    aria-label={`删除 ${entry.displayWord}`}
                  >
                    <Trash2 size={17} />
                  </button>
                </div>
              </footer>
            </article>
          ))}
        </div>
      ) : (
        <EmptyState
          icon={<BookOpenCheck size={30} />}
          title={vocabulary.length ? '没有符合条件的生词' : '生词本还是空的'}
          action={
            vocabulary.length ? (
              <button
                type="button"
                className="button button--primary"
                onClick={() => {
                  setQuery('')
                  setFilter('all')
                }}
              >
                清除筛选
              </button>
            ) : (
              <Link to="/library" className="button button--primary">
                去读一篇文章
              </Link>
            )
          }
        >
          {vocabulary.length
            ? '换个关键词或掌握状态查看。'
            : '阅读时轻点不熟悉的英文单词，它就会带着原句语境自动出现在这里。'}
        </EmptyState>
      )}
    </div>
  )
}
