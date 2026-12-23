import { describe, expect, it } from 'vitest'
import {
  cleanHtmlToParagraphs,
  canonicalizeUrl,
  isUsableArticle,
  mergeArticleLibraries,
  parseFeedDocument,
  toArticle
} from './lib/feed.mjs'

const source = {
  id: 'science-daily',
  name: 'ScienceDaily',
  homepage: 'https://www.sciencedaily.com/',
  rights: '公开 RSS 摘要；版权归 ScienceDaily 及原作者。',
  license: '公开 RSS 摘要，仅作个人学习。',
  sourceType: 'aggregator',
  region: 'north-america',
  defaultTopic: 'science',
  feeds: []
}

describe('feed collection', () => {
  it('cleans feed HTML into readable paragraphs and removes scripts and boilerplate', () => {
    const html = `
      <div>
        <script>alert('bad')</script>
        <p>Hello <strong>world</strong>. This is the first paragraph.</p>
        <p>Second&nbsp;one has useful detail.</p>
        <p>The post appeared first on Example.</p>
      </div>`

    expect(cleanHtmlToParagraphs(html)).toEqual([
      'Hello world. This is the first paragraph.',
      'Second one has useful detail.'
    ])
  })

  it('reads media:content and content:encoded from an RSS document', () => {
    const xml = `<?xml version="1.0"?>
      <rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/"
        xmlns:media="http://search.yahoo.com/mrss/" xmlns:dc="http://purl.org/dc/elements/1.1/">
        <channel>
          <title>Example Science</title>
          <item>
            <title>Batteries learn to cool themselves</title>
            <link>https://example.com/story?utm_source=rss</link>
            <pubDate>Mon, 21 Dec 2026 08:30:00 GMT</pubDate>
            <dc:creator>Ada Researcher</dc:creator>
            <description>Short teaser.</description>
            <content:encoded><![CDATA[<p>${'Full paragraph words. '.repeat(30)}</p><p>Second full paragraph.</p>]]></content:encoded>
            <media:content url="https://example.com/image.jpg" medium="image" />
            <category>Technology</category>
          </item>
        </channel>
      </rss>`

    const parsed = parseFeedDocument(xml)
    expect(parsed.feedTitle).toBe('Example Science')
    expect(parsed.items).toHaveLength(1)
    expect(parsed.items[0]).toMatchObject({
      title: 'Batteries learn to cool themselves',
      link: 'https://example.com/story?utm_source=rss',
      author: 'Ada Researcher',
      imageUrl: 'https://example.com/image.jpg'
    })
    expect(parsed.items[0].contentHtml).toContain('Full paragraph words.')
  })

  it('reads Atom entry links and content', () => {
    const xml = `<?xml version="1.0" encoding="utf-8"?>
      <feed xmlns="http://www.w3.org/2005/Atom">
        <title>The Conversation</title>
        <entry>
          <title>Why public libraries still matter</title>
          <link rel="alternate" href="https://theconversation.com/example-123" />
          <published>2026-12-20T10:00:00Z</published>
          <updated>2026-12-21T10:00:00Z</updated>
          <author><name>Dr Reader</name></author>
          <summary>Short summary.</summary>
          <content type="html"><![CDATA[<p>A full opening paragraph about libraries.</p>]]></content>
        </entry>
      </feed>`

    const parsed = parseFeedDocument(xml)
    expect(parsed.feedTitle).toBe('The Conversation')
    expect(parsed.items[0]).toMatchObject({
      title: 'Why public libraries still matter',
      link: 'https://theconversation.com/example-123',
      author: 'Dr Reader'
    })
    expect(parsed.items[0].contentHtml).toContain('A full opening paragraph')
  })

  it('labels long feed bodies as full reading and short RSS descriptions as brief reading', () => {
    const baseItem = {
      title: 'A useful report',
      link: 'https://example.com/report?utm_medium=feed',
      publishedAt: '2026-12-21T00:00:00.000Z',
      author: 'Staff'
    }
    const full = toArticle(
      {
        ...baseItem,
        contentHtml: `<p>${'A carefully explained sentence about the discovery. '.repeat(30)}</p>`
      },
      source,
      'Science',
      'science',
      '2026-12-22T00:00:00.000Z'
    )
    const brief = toArticle(
      {
        ...baseItem,
        link: 'https://example.com/brief',
        contentHtml: '<p>A short RSS summary with the central finding.</p>'
      },
      source,
      'Science',
      'science',
      '2026-12-22T00:00:00.000Z'
    )

    expect(full.kind).toBe('full')
    expect(full.url).toBe('https://example.com/report')
    expect(full.paragraphs.length).toBeGreaterThan(0)
    expect(full.source).toMatchObject({
      sourceType: 'aggregator',
      region: 'north-america'
    })
    expect(brief.kind).toBe('brief')
    expect(brief.summary).toContain('central finding')
    expect(brief.license).toContain('RSS')
  })

  it('rejects feed shells that contain only a title or a handful of navigation words', () => {
    expect(isUsableArticle({ wordCount: 3, paragraphs: ['Volume 21 – Issue 4'] })).toBe(false)
    expect(
      isUsableArticle({
        wordCount: 24,
        paragraphs: ['A concise but genuine news summary with a clear subject and verb.']
      })
    ).toBe(true)
  })

  it('deduplicates tracking variants and keeps newer, unique articles first', () => {
    expect(canonicalizeUrl('https://example.com/a?utm_source=x&id=7#top')).toBe(
      'https://example.com/a?id=7'
    )

    const make = (id, url, title, publishedAt, ingestedAt) => ({
      id,
      url,
      title,
      publishedAt,
      ingestedAt,
      contentHash: id,
      paragraphs: ['Useful words.'],
      source: { id: 'test' }
    })
    const existing = [make('old', 'https://example.com/a', 'Same story', '2026-12-20T00:00:00Z', '2026-12-20T01:00:00Z')]
    const incoming = [
      make('duplicate-url', 'https://example.com/a?utm_campaign=daily', 'Same story updated', '2026-12-21T00:00:00Z', '2026-12-21T01:00:00Z'),
      make('duplicate-title', 'https://example.com/b', 'Same story updated', '2026-12-21T02:00:00Z', '2026-12-21T03:00:00Z'),
      make('fresh', 'https://example.com/c', 'A genuinely new story', '2026-12-21T04:00:00Z', '2026-12-21T05:00:00Z')
    ]

    const merged = mergeArticleLibraries(existing, incoming, {
      now: new Date('2026-12-22T00:00:00Z'),
      maxArticles: 20
    })
    expect(merged.map((article) => article.id)).toEqual(['fresh', 'duplicate-url'])
  })
})
