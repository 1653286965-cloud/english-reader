import { Bookmark, Clock3, FileText, Sparkles } from 'lucide-react'
import { Link } from 'react-router-dom'
import type { Article } from '../types'
import { useApp } from '../context/AppContext'
import { getArticleLength, getLengthLabel } from '../lib/library'
import {
  formatShortDate,
  TOPIC_META
} from '../lib/presentation'
import {
  getSourceRegion,
  getSourceType,
  SOURCE_REGION_META,
  SOURCE_TYPE_META
} from '../lib/sources'

interface ArticleCardProps {
  article: Article
  variant?: 'standard' | 'compact' | 'feature'
}

export function ArticleCard({ article, variant = 'standard' }: ArticleCardProps) {
  const { favoriteIds, toggleFavorite, progressById } = useApp()
  const favorite = favoriteIds.has(article.id)
  const length = getArticleLength(article.wordCount)
  const progress = progressById[article.id]
  const sourceType = getSourceType(article.source)
  const sourceRegion = getSourceRegion(article.source)
  const sourceTypeMeta = SOURCE_TYPE_META[sourceType]
  const preview =
    article.kind === 'brief'
      ? article.summary || article.paragraphs[0]
      : article.deck || article.paragraphs[0]

  return (
    <article className={`article-card article-card--${variant}`} data-topic={article.topic}>
      <div className="article-card__visual" aria-hidden="true">
        <span className="article-card__monogram">{article.source.name.charAt(0)}</span>
        <span className="article-card__source">{article.source.name}</span>
        <span className={`kind-badge kind-badge--${article.kind}`}>
          {article.kind === 'full' ? (
            <>
              <FileText size={13} /> 全文精读
            </>
          ) : (
            <>
              <Sparkles size={13} /> 摘要速读
            </>
          )}
        </span>
      </div>
      <div className="article-card__body">
        <div className="article-card__meta">
          <span className="topic-pill">{TOPIC_META[article.topic].short}</span>
          <span
            className={`source-type-badge source-type-badge--${sourceType}`}
            title={`${sourceTypeMeta.description}${sourceRegion ? ` 来源地区：${SOURCE_REGION_META[sourceRegion].label}。` : ''}`}
          >
            {sourceTypeMeta.short}
          </span>
          <span>{formatShortDate(article.publishedAt)}</span>
          <span className="dot-separator" />
          <span>{getLengthLabel(length)}</span>
          <span className="dot-separator" />
          <span>
            <Clock3 size={13} /> {article.readingMinutes} 分钟
          </span>
        </div>
        <Link className="article-card__title-link" to={`/read/${article.id}`}>
          <h3>{article.title}</h3>
        </Link>
        {variant !== 'compact' && <p className="article-card__preview">{preview}</p>}
        <div className="article-card__footer">
          <span>
            {article.wordCount} 词 · {article.author || article.section}
          </span>
          <button
            type="button"
            className={`icon-button article-card__favorite ${favorite ? 'is-active' : ''}`}
            aria-label={favorite ? `取消收藏：${article.title}` : `收藏：${article.title}`}
            aria-pressed={favorite}
            onClick={() => void toggleFavorite(article.id)}
          >
            <Bookmark size={19} fill={favorite ? 'currentColor' : 'none'} />
          </button>
        </div>
        {progress && !progress.completed && progress.progress > 0.02 && (
          <div className="mini-progress" aria-label={`已读 ${Math.round(progress.progress * 100)}%`}>
            <span style={{ width: `${Math.max(4, progress.progress * 100)}%` }} />
          </div>
        )}
      </div>
    </article>
  )
}
