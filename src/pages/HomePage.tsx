import {
  ArrowRight,
  BookOpen,
  Bookmark,
  ChevronRight,
  Clock3,
  FileText,
  Search,
  Sparkles
} from 'lucide-react'
import { useMemo, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArticleCard } from '../components/ArticleCard'
import { ErrorState, LoadingState } from '../components/States'
import { useApp } from '../context/AppContext'
import {
  filterArticles,
  getArticleLength,
  getLengthLabel
} from '../lib/library'
import {
  formatRelativeDate,
  todayLabel,
  TOPIC_META
} from '../lib/presentation'
import { getSourceType, SOURCE_TYPE_META } from '../lib/sources'
import type { ArticleLength, Topic } from '../types'

const TOPICS: Topic[] = [
  'world',
  'business',
  'technology',
  'science',
  'culture',
  'environment',
  'health'
]

const LENGTHS: Array<{ value: ArticleLength | 'all'; label: string }> = [
  { value: 'all', label: '全部篇幅' },
  { value: 'short', label: '短篇' },
  { value: 'medium', label: '中篇' },
  { value: 'long', label: '长篇' }
]

export function HomePage() {
  const {
    articles,
    loading,
    libraryError,
    libraryGeneratedAt,
    favoriteIds,
    toggleFavorite,
    progressById
  } = useApp()
  const navigate = useNavigate()
  const [topic, setTopic] = useState<Topic | 'all'>('all')
  const [length, setLength] = useState<ArticleLength | 'all'>('all')
  const [query, setQuery] = useState('')

  const featured = useMemo(
    () =>
      articles.find((article) => article.featured) ??
      articles.find((article) => article.kind === 'full') ??
      articles[0],
    [articles]
  )
  const recent = useMemo(
    () =>
      filterArticles(articles, { topic, length, query })
        .filter((article) => {
          const filtering = topic !== 'all' || length !== 'all' || query.trim()
          return filtering || article.id !== featured?.id
        })
        .slice(0, 9),
    [articles, featured?.id, length, query, topic]
  )
  const continueReading = useMemo(() => {
    const latest = Object.values(progressById)
      .filter((item) => !item.completed && item.progress > 0.02 && item.progress < 0.95)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0]
    return latest ? articles.find((article) => article.id === latest.articleId) : undefined
  }, [articles, progressById])

  if (loading) return <LoadingState label="正在整理今天的外刊…" />
  if (libraryError && !articles.length) {
    return (
      <ErrorState
        message={`${libraryError}。如果已经联网，请刷新页面重试。`}
        action={
          <button type="button" className="button button--primary" onClick={() => location.reload()}>
            重新加载
          </button>
        }
      />
    )
  }

  function submitSearch(event: FormEvent) {
    event.preventDefault()
    navigate(`/library?q=${encodeURIComponent(query.trim())}`)
  }

  const fullCount = articles.filter((article) => article.kind === 'full').length
  const sourceCount = new Set(articles.map((article) => article.source.id)).size

  return (
    <div className="page home-page">
      <header className="home-hero-heading">
        <div>
          <p className="eyebrow">DAILY READER · {todayLabel()}</p>
          <h1>
            在真实世界里，
            <br />
            <em>读懂英语。</em>
          </h1>
          <p className="home-hero-heading__lead">
            每天精选近期国际媒体与公共知识来源。短篇快速抓重点，长篇完整精读；点词、听读、翻译与笔记都在同一页完成。
          </p>
        </div>
        <div className="daily-stats" aria-label="内容库概况">
          <div>
            <strong>{articles.length}</strong>
            <span>近两周文章</span>
          </div>
          <div>
            <strong>{sourceCount}</strong>
            <span>内容来源</span>
          </div>
          <div>
            <strong>{fullCount}</strong>
            <span>全文精读</span>
          </div>
        </div>
      </header>

      <form className="global-search" role="search" onSubmit={submitSearch}>
        <Search size={20} aria-hidden="true" />
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="搜索标题、主题或正文关键词…"
          aria-label="搜索文章"
        />
        <button type="submit">搜索文章库</button>
      </form>

      {continueReading && (
        <Link to={`/read/${continueReading.id}`} className="continue-card">
          <span className="continue-card__icon">
            <BookOpen size={22} />
          </span>
          <div>
            <span>继续上次阅读</span>
            <strong>{continueReading.title}</strong>
          </div>
          <span className="continue-card__progress">
            {Math.round((progressById[continueReading.id]?.progress ?? 0) * 100)}%
          </span>
          <ChevronRight size={20} />
        </Link>
      )}

      {featured && (
        <section className="featured-story" data-topic={featured.topic} aria-labelledby="featured-title">
          <div className="featured-story__art" aria-hidden="true">
            <span className="featured-story__orb featured-story__orb--one" />
            <span className="featured-story__orb featured-story__orb--two" />
            <span className="featured-story__grid" />
            <span className="featured-story__label">TODAY'S LONG READ</span>
            <span className="featured-story__letter">{featured.source.name.charAt(0)}</span>
          </div>
          <div className="featured-story__content">
            <div className="featured-story__meta">
              <span>{TOPIC_META[featured.topic].label}</span>
              <i />
              <span>
                {featured.source.name} ·{' '}
                {SOURCE_TYPE_META[getSourceType(featured.source)].short}
              </span>
              <i />
              <span>{formatRelativeDate(featured.publishedAt)}</span>
            </div>
            <h2 id="featured-title">
              <Link to={`/read/${featured.id}`}>{featured.title}</Link>
            </h2>
            <p>
              {featured.deck ||
                featured.summary ||
                featured.paragraphs[0]?.slice(0, 280)}
            </p>
            <div className="featured-story__facts">
              <span>
                <FileText size={16} /> {featured.kind === 'full' ? '全文精读' : '摘要速读'}
              </span>
              <span>
                <Clock3 size={16} /> {getLengthLabel(getArticleLength(featured.wordCount))} ·{' '}
                {featured.readingMinutes} 分钟
              </span>
              <span>{featured.wordCount} 英文词</span>
            </div>
            <div className="featured-story__actions">
              <Link className="button button--light" to={`/read/${featured.id}`}>
                开始精读 <ArrowRight size={18} />
              </Link>
              <button
                type="button"
                className={`button button--ghost-light ${favoriteIds.has(featured.id) ? 'is-active' : ''}`}
                onClick={() => void toggleFavorite(featured.id)}
              >
                <Bookmark
                  size={18}
                  fill={favoriteIds.has(featured.id) ? 'currentColor' : 'none'}
                />
                {favoriteIds.has(featured.id) ? '已收藏' : '收藏'}
              </button>
            </div>
          </div>
        </section>
      )}

      <section className="discovery-section">
        <div className="section-heading">
          <div>
            <p className="eyebrow">EXPLORE BY TOPIC</p>
            <h2>今天想读什么？</h2>
          </div>
          <span className="section-heading__count">
            {libraryGeneratedAt ? `内容更新于 ${formatRelativeDate(libraryGeneratedAt)}` : ''}
          </span>
        </div>
        <div className="chip-row" aria-label="按主题筛选">
          <button
            type="button"
            className={`filter-chip ${topic === 'all' ? 'is-active' : ''}`}
            onClick={() => setTopic('all')}
          >
            全部主题
          </button>
          {TOPICS.map((value) => (
            <button
              type="button"
              key={value}
              className={`filter-chip ${topic === value ? 'is-active' : ''}`}
              onClick={() => setTopic(value)}
            >
              {TOPIC_META[value].short}
              <small>{articles.filter((article) => article.topic === value).length}</small>
            </button>
          ))}
        </div>
        <div className="length-row" aria-label="按篇幅筛选">
          <span>阅读篇幅</span>
          {LENGTHS.map((item) => (
            <button
              key={item.value}
              type="button"
              className={length === item.value ? 'is-active' : ''}
              onClick={() => setLength(item.value)}
            >
              {item.label}
            </button>
          ))}
        </div>
      </section>

      <section className="article-section" aria-labelledby="recent-heading">
        <div className="section-heading">
          <div>
            <h2 id="recent-heading">最近更新</h2>
            <p>长短篇混排，按发布时间从新到旧</p>
          </div>
          <Link to="/library" className="text-link">
            查看全部 {articles.length} 篇 <ArrowRight size={16} />
          </Link>
        </div>
        {recent.length ? (
          <div className="article-grid">
            {recent.map((article) => (
              <ArticleCard key={article.id} article={article} />
            ))}
          </div>
        ) : (
          <div className="inline-empty">
            <Sparkles size={22} />
            <p>这个筛选组合暂时没有文章，换一个主题或篇幅试试。</p>
          </div>
        )}
      </section>
    </div>
  )
}
