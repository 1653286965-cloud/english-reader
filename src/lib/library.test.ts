import { describe, expect, it } from 'vitest'
import type { Article, ArticleLength } from '../types'
import {
  combineArticleSets,
  filterArticles,
  getArticleLength,
  getLengthLabel
} from './library'

function article(
  id: string,
  overrides: Partial<Article> & { wordCount?: number } = {}
): Article {
  return {
    id,
    title: `Article ${id}`,
    source: {
      id: 'source',
      name: 'Daily Source',
      homepage: 'https://example.com',
      rights: 'RSS'
    },
    section: 'Science',
    topic: 'science',
    publishedAt: '2026-12-22T00:00:00.000Z',
    ingestedAt: '2026-12-22T01:00:00.000Z',
    kind: 'brief',
    url: `https://example.com/${id}`,
    wordCount: 120,
    readingMinutes: 1,
    paragraphs: ['A paragraph about resilient cities and clean energy.'],
    tags: ['climate'],
    license: 'RSS',
    contentHash: id,
    ...overrides
  }
}

describe('article library helpers', () => {
  it('classifies short, medium and long reading by actual word count', () => {
    expect(getArticleLength(179)).toBe('short')
    expect(getArticleLength(180)).toBe('medium')
    expect(getArticleLength(649)).toBe('medium')
    expect(getArticleLength(650)).toBe('long')
    expect(getLengthLabel('short')).toBe('短篇')
    expect(getLengthLabel('long')).toBe('长篇')
  })

  it('filters by topic, source, reading length and case-insensitive keyword', () => {
    const articles = [
      article('ai', {
        title: 'AI changes the office',
        topic: 'technology',
        source: { ...article('x').source, id: 'npr', name: 'NPR' },
        wordCount: 700,
        kind: 'full'
      }),
      article('cities', {
        title: 'How cities stay cool',
        topic: 'environment',
        source: { ...article('x').source, id: 'guardian', name: 'The Guardian' },
        wordCount: 220,
        kind: 'full',
        paragraphs: ['Urban trees make neighbourhoods more RESILIENT.']
      }),
      article('short', {
        title: 'A quick science brief',
        topic: 'environment',
        source: { ...article('x').source, id: 'guardian', name: 'The Guardian' },
        wordCount: 60
      })
    ]

    const filters = {
      query: 'resilient',
      topic: 'environment' as const,
      source: 'guardian',
      length: 'medium' as ArticleLength
    }
    expect(filterArticles(articles, filters).map((item) => item.id)).toEqual(['cities'])
    expect(
      filterArticles(articles, { ...filters, query: '', length: 'long' }).map(
        (item) => item.id
      )
    ).toEqual([])
    expect(
      filterArticles(articles, {
        query: '',
        sourceType: 'news',
        region: 'europe'
      }).map((item) => item.id)
    ).toEqual(['cities', 'short'])
  })

  it('filters legacy and explicitly classified sources by authority type and region', () => {
    const official = article('nasa-brief', {
      source: {
        ...article('x').source,
        id: 'nasa',
        name: 'NASA',
        sourceType: 'official',
        region: 'north-america'
      }
    })
    const analysis = article('analysis', {
      source: {
        ...article('x').source,
        id: 'the-conversation',
        name: 'The Conversation'
      }
    })
    const personal = article('mine', {
      source: {
        ...article('x').source,
        id: 'personal-import',
        name: '个人导入'
      }
    })

    expect(
      filterArticles([official, analysis, personal], {
        sourceType: 'official',
        region: 'north-america'
      }).map((item) => item.id)
    ).toEqual(['nasa-brief'])
    expect(
      filterArticles([official, analysis, personal], {
        sourceType: 'analysis',
        region: 'global'
      }).map((item) => item.id)
    ).toEqual(['analysis'])
    expect(
      filterArticles([official, analysis, personal], { sourceType: 'personal' })
    ).toEqual([personal])
  })

  it('combines imported and curated articles with imported copies taking precedence', () => {
    const curated = article('same', { title: 'Curated version' })
    const imported = article('same', { title: 'My imported version', imported: true })
    expect(combineArticleSets([curated, article('other')], [imported])).toMatchObject([
      { id: 'same', title: 'My imported version' },
      { id: 'other' }
    ])
  })
})
