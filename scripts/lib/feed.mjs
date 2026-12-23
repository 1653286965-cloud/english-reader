import { createHash } from 'node:crypto'
import { XMLParser } from 'fast-xml-parser'
import * as cheerio from 'cheerio'

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  cdataPropName: '#cdata',
  textNodeName: '#text',
  trimValues: false,
  parseTagValue: false,
  processEntities: true
})

function textValue(node) {
  if (node === undefined || node === null) return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return textValue(node[0])
  if (typeof node === 'object') {
    const parts = [node['#cdata'], node['#text']]
      .filter((part) => part !== undefined && part !== null)
      .map((part) => (typeof part === 'string' ? part : textValue(part)))
    return parts.join('')
  }
  return ''
}

function firstNode(value) {
  return Array.isArray(value) ? value[0] : value
}

function normalizeDate(value, fallback) {
  const timestamp = Date.parse(textValue(value))
  return Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : fallback
}

function atomLink(entry) {
  const links = Array.isArray(entry.link) ? entry.link : [entry.link]
  const alternate =
    links.find((link) => link && typeof link === 'object' && (!link['@_rel'] || link['@_rel'] === 'alternate')) ??
    links[0]
  if (alternate && typeof alternate === 'object') return alternate['@_href'] ?? ''
  return textValue(alternate)
}

export function parseFeedDocument(xml, receivedAt = new Date().toISOString()) {
  const document = parser.parse(xml)
  const rss = document.rss?.channel
  const rdfRoot = document['rdf:RDF']
  const rdfChannel = rdfRoot?.channel
  const atom = document.feed

  if (rss || rdfRoot) {
    const channel = rss ?? rdfChannel
    const rawItems = rss?.item ?? rdfRoot?.item ?? channel?.item ?? []
    const items = (Array.isArray(rawItems) ? rawItems : [rawItems])
      .filter(Boolean)
      .map((item) => {
        const contentNode = item['content:encoded'] ?? item.content
        const summaryNode = item.description ?? item.summary
        const media = firstNode(item['media:content'] ?? item['media:group']?.['media:content'])
        const enclosure = firstNode(item.enclosure)
        const dateNode = item.pubDate ?? item.published ?? item['dc:date'] ?? item.updated
        return {
          title: textValue(item.title).trim(),
          link: textValue(item.link ?? item.guid).trim(),
          publishedAt: normalizeDate(dateNode, receivedAt),
          author: textValue(item['dc:creator'] ?? item.author ?? item.creator).trim(),
          contentHtml: textValue(contentNode) || textValue(summaryNode),
          summaryHtml: textValue(summaryNode),
          imageUrl:
            media?.['@_url'] ??
            enclosure?.['@_url'] ??
            (enclosure?.['@_type']?.startsWith('image/') ? enclosure['@_url'] : undefined),
          categories: (Array.isArray(item.category) ? item.category : [item.category])
            .map((category) => textValue(category).trim())
            .filter(Boolean)
        }
      })
      .filter((item) => item.title && item.link)
    return { feedTitle: textValue(channel?.title).trim(), items }
  }

  if (atom) {
    const rawEntries = atom.entry ?? []
    const items = (Array.isArray(rawEntries) ? rawEntries : [rawEntries])
      .filter(Boolean)
      .map((entry) => {
        const author = firstNode(entry.author)
        const dateNode = entry.published ?? entry.updated
        return {
          title: textValue(entry.title).trim(),
          link: atomLink(entry).trim(),
          publishedAt: normalizeDate(dateNode, receivedAt),
          author: textValue(author?.name ?? author).trim(),
          contentHtml: textValue(entry.content) || textValue(entry.summary),
          summaryHtml: textValue(entry.summary),
          imageUrl: undefined,
          categories: (Array.isArray(entry.category) ? entry.category : [entry.category])
            .map((category) => category?.['@_term'] ?? textValue(category).trim())
            .filter(Boolean)
        }
      })
      .filter((item) => item.title && item.link)
    return { feedTitle: textValue(atom.title).trim(), items }
  }

  throw new Error('无法识别 RSS、RDF 或 Atom 订阅格式')
}

const BOILERPLATE =
  /^(the post .*appeared first on|continue reading|read more|related:|sign up for|subscribe to|share this|follow us|image source|image caption|this article (was|has been) (originally )?published)/i

export function cleanHtmlToParagraphs(html) {
  if (!html) return []
  const $ = cheerio.load(`<main id="feed-root">${html}</main>`)
  $('#feed-root script, #feed-root style, #feed-root noscript, #feed-root svg, #feed-root form, #feed-root button, #feed-root nav, #feed-root aside').remove()

  let paragraphs = $('#feed-root p')
    .map((_, element) => $(element).text().replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim())
    .get()

  if (!paragraphs.length) {
    const fallback = $('#feed-root').text().replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim()
    if (fallback) paragraphs = [fallback]
  }

  const seen = new Set()
  return paragraphs
    .filter((paragraph) => paragraph.length >= 24)
    .filter((paragraph) => !BOILERPLATE.test(paragraph))
    .map((paragraph) => (paragraph.length > 2500 ? `${paragraph.slice(0, 2497)}…` : paragraph))
    .filter((paragraph) => {
      const key = paragraph.toLowerCase()
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
    .slice(0, 90)
}

export function canonicalizeUrl(rawUrl) {
  try {
    const url = new URL(rawUrl)
    for (const key of Array.from(url.searchParams.keys())) {
      if (
        key.toLowerCase().startsWith('utm_') ||
        ['fbclid', 'gclid', 'mc_cid', 'mc_eid', 'ref', 'source'].includes(key.toLowerCase())
      ) {
        url.searchParams.delete(key)
      }
    }
    url.hash = ''
    return url.toString().replace(/\/$/, '')
  } catch {
    return rawUrl.trim()
  }
}

function shortHash(value, length = 12) {
  return createHash('sha1').update(value).digest('hex').slice(0, length)
}

function countWords(text) {
  return Array.from(text.matchAll(/[A-Za-z]+(?:['’\-][A-Za-z]+)*/g)).length
}

export function toArticle(
  item,
  source,
  section,
  topic,
  ingestedAt = new Date().toISOString()
) {
  const url = canonicalizeUrl(item.link)
  const paragraphs = cleanHtmlToParagraphs(item.contentHtml || item.summaryHtml)
  const wordCount = countWords(paragraphs.join(' '))
  const kind = wordCount >= 180 ? 'full' : 'brief'
  const title = item.title.replace(/\s+/g, ' ').trim()
  const publishedAt = item.publishedAt || ingestedAt
  const contentHash = createHash('sha256')
    .update(`${title}\n${url}\n${paragraphs.join('\n')}`)
    .digest('hex')

  return {
    id: `${source.id}-${shortHash(url)}`,
    title,
    deck: kind === 'brief' ? paragraphs[0]?.slice(0, 180) : undefined,
    source: {
      id: source.id,
      name: source.name,
      homepage: source.homepage,
      rights: source.rights,
      sourceType: source.sourceType,
      region: source.region
    },
    section,
    topic,
    publishedAt,
    ingestedAt,
    kind,
    url,
    author: item.author || undefined,
    imageUrl: item.imageUrl || undefined,
    wordCount,
    readingMinutes: Math.max(1, Math.round(wordCount / 220)),
    paragraphs,
    summary: kind === 'brief' ? paragraphs.join(' ') : undefined,
    tags: Array.from(new Set([...(item.categories ?? []), topic, section]))
      .map((tag) => String(tag).trim())
      .filter((tag) => tag && tag.length <= 40)
      .slice(0, 8),
    license: source.license,
    featured: false,
    contentHash
  }
}

export function isUsableArticle(article) {
  return (
    article.wordCount >= 12 &&
    Array.isArray(article.paragraphs) &&
    article.paragraphs.length > 0 &&
    article.paragraphs.some((paragraph) => paragraph.split(/\s+/).length >= 8)
  )
}

function normalizedTitle(title) {
  return title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
}

export function mergeArticleLibraries(
  existing,
  incoming,
  { now = new Date(), maxArticles = 120, maxAgeDays = 14 } = {}
) {
  const cutoff = now.getTime() - maxAgeDays * 24 * 60 * 60 * 1000
  const urls = new Set()
  const titles = new Set()
  const merged = []

  for (const article of [...incoming, ...existing]) {
    if (!article || !article.url || !article.title || !article.publishedAt) continue
    if (typeof article.wordCount === 'number' && !isUsableArticle(article)) continue
    const timestamp = Date.parse(article.publishedAt)
    if (!Number.isFinite(timestamp) || timestamp < cutoff) continue
    const urlKey = canonicalizeUrl(article.url)
    const titleKey = normalizedTitle(article.title)
    if (urls.has(urlKey) || (titleKey && titles.has(titleKey))) continue
    urls.add(urlKey)
    if (titleKey) titles.add(titleKey)
    merged.push(article)
  }

  merged.sort((a, b) => {
    const dateOrder = Date.parse(b.publishedAt) - Date.parse(a.publishedAt)
    if (dateOrder !== 0) return dateOrder
    return a.id.localeCompare(b.id)
  })
  return merged.slice(0, maxArticles)
}
