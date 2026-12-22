import type {
  Article,
  ArticleLength,
  Topic
} from '../types'

export interface ArticleFilters {
  query?: string
  topic?: Topic | 'all'
  source?: string
  length?: ArticleLength | 'all'
}

export function getArticleLength(wordCount: number): ArticleLength {
  if (wordCount < 180) return 'short'
  if (wordCount < 650) return 'medium'
  return 'long'
}

export function getLengthLabel(length: ArticleLength): string {
  return { short: '短篇', medium: '中篇', long: '长篇' }[length]
}

export function filterArticles(
  articles: Article[],
  filters: ArticleFilters
): Article[] {
  const query = filters.query?.trim().toLowerCase() ?? ''
  const topic = filters.topic ?? 'all'
  const source = filters.source ?? 'all'
  const length = filters.length ?? 'all'

  return articles.filter((article) => {
    if (topic !== 'all' && article.topic !== topic) return false
    if (source !== 'all' && article.source.id !== source) return false
    if (length !== 'all' && getArticleLength(article.wordCount) !== length) return false
    if (!query) return true

    const haystack = [
      article.title,
      article.deck,
      article.summary,
      article.source.name,
      article.section,
      ...article.tags,
      ...article.paragraphs
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase()
    return haystack.includes(query)
  })
}

export function combineArticleSets(
  curated: Article[],
  imported: Article[]
): Article[] {
  const importedIds = new Set(imported.map((article) => article.id))
  return [...imported, ...curated.filter((article) => !importedIds.has(article.id))]
}
