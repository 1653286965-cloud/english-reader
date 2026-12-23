import { BookOpenText, RotateCcw, Search, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ArticleCard } from '../components/ArticleCard'
import { EmptyState, LoadingState } from '../components/States'
import { useApp } from '../context/AppContext'
import { filterArticles } from '../lib/library'
import { TOPIC_META } from '../lib/presentation'
import {
  getSourceRegion,
  getSourceType,
  SOURCE_REGION_META,
  SOURCE_TYPE_META
} from '../lib/sources'
import type {
  ArticleLength,
  SourceRegion,
  SourceType,
  Topic
} from '../types'

export function LibraryPage() {
  const { articles, loading } = useApp()
  const [searchParams, setSearchParams] = useSearchParams()
  const [query, setQuery] = useState(searchParams.get('q') ?? '')
  const [topic, setTopic] = useState<Topic | 'all'>(
    (searchParams.get('topic') as Topic | null) ?? 'all'
  )
  const [source, setSource] = useState('all')
  const [sourceType, setSourceType] = useState<SourceType | 'all'>('all')
  const [region, setRegion] = useState<SourceRegion | 'all'>('all')
  const [length, setLength] = useState<ArticleLength | 'all'>('all')

  const sources = useMemo(
    () => Array.from(new Map(articles.map((article) => [article.source.id, article.source])).values()),
    [articles]
  )
  const availableSourceTypes = useMemo(
    () =>
      (Object.keys(SOURCE_TYPE_META) as SourceType[]).filter((value) =>
        articles.some((article) => getSourceType(article.source) === value)
      ),
    [articles]
  )
  const availableRegions = useMemo(
    () =>
      (Object.keys(SOURCE_REGION_META) as SourceRegion[]).filter((value) =>
        articles.some((article) => getSourceRegion(article.source) === value)
      ),
    [articles]
  )
  const filtered = useMemo(
    () =>
      filterArticles(articles, {
        query,
        topic,
        source,
        sourceType,
        region,
        length
      }),
    [articles, length, query, region, source, sourceType, topic]
  )

  function resetFilters() {
    setQuery('')
    setTopic('all')
    setSource('all')
    setSourceType('all')
    setRegion('all')
    setLength('all')
    setSearchParams({})
  }

  if (loading) return <LoadingState label="正在打开文章库…" />

  return (
    <div className="page library-page">
      <header className="page-heading page-heading--split">
        <div>
          <p className="eyebrow">THE LIBRARY</p>
          <h1>文章库</h1>
          <p>从短篇摘要到完整长文，按主题、来源属性、发布地区与篇幅找到适合此刻的一篇。</p>
        </div>
        <div className="library-count">
          <strong>{filtered.length}</strong>
          <span>当前命中 / 共 {articles.length} 篇</span>
        </div>
      </header>

      <div className="library-toolbar">
        <label className="search-field">
          <Search size={19} aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="搜索标题、摘要、正文或来源…"
            aria-label="搜索文章库"
          />
          {query && (
            <button type="button" aria-label="清空搜索" onClick={() => setQuery('')}>
              <X size={17} />
            </button>
          )}
        </label>
        <div className="select-filters">
          <label>
            <span>主题</span>
            <select
              value={topic}
              onChange={(event) => setTopic(event.target.value as Topic | 'all')}
            >
              <option value="all">全部主题</option>
              {(Object.keys(TOPIC_META) as Topic[]).map((value) => (
                <option key={value} value={value}>
                  {TOPIC_META[value].short}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>来源</span>
            <select value={source} onChange={(event) => setSource(event.target.value)}>
              <option value="all">全部来源</option>
              {sources.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>来源类型</span>
            <select
              value={sourceType}
              onChange={(event) =>
                setSourceType(event.target.value as SourceType | 'all')
              }
            >
              <option value="all">全部来源类型</option>
              {availableSourceTypes.map((value) => (
                <option key={value} value={value}>
                  {SOURCE_TYPE_META[value].label}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>来源地区</span>
            <select
              value={region}
              onChange={(event) =>
                setRegion(event.target.value as SourceRegion | 'all')
              }
            >
              <option value="all">全部来源地区</option>
              {availableRegions.map((value) => (
                <option key={value} value={value}>
                  {SOURCE_REGION_META[value].label}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>篇幅</span>
            <select
              value={length}
              onChange={(event) => setLength(event.target.value as ArticleLength | 'all')}
            >
              <option value="all">全部篇幅</option>
              <option value="short">短篇 · 180 词以内</option>
              <option value="medium">中篇 · 180–649 词</option>
              <option value="long">长篇 · 650 词以上</option>
            </select>
          </label>
        </div>
      </div>

      {filtered.length ? (
        <div className="article-grid article-grid--library">
          {filtered.map((article) => (
            <ArticleCard key={article.id} article={article} />
          ))}
        </div>
      ) : (
        <EmptyState
          icon={<BookOpenText size={30} />}
          title="没有找到符合条件的文章"
          action={
            <button type="button" className="button button--primary" onClick={resetFilters}>
              <RotateCcw size={17} /> 清除筛选
            </button>
          }
        >
          试试更短的关键词，或放宽主题、来源类型、地区、来源和篇幅条件。
        </EmptyState>
      )}

      <p className="library-rights-note">
        内容仅来自各来源公开 RSS / Atom 订阅实际提供的全文或摘要，不绕过付费墙。版权归原作者与出版方；需要阅读原文页面时可
        <Link to="/settings">查看来源说明</Link>。
      </p>
    </div>
  )
}
