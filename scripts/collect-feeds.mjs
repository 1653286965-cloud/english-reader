import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  isUsableArticle,
  mergeArticleLibraries,
  parseFeedDocument,
  toArticle
} from './lib/feed.mjs'
import { SOURCES } from './sources.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const LIBRARY_PATH = resolve(ROOT, 'public/data/library.json')
const REPORT_PATH = resolve(ROOT, 'public/data/collection-report.json')
const MAX_CONCURRENCY = 6
const REQUEST_TIMEOUT_MS = 22_000

function classifyTopic(categories, title, fallback) {
  const text = `${categories.join(' ')} ${title}`.toLowerCase()
  const rules = [
    ['business', /\b(business|econom|market|finance|bank|trade|company|startup|industry|work|money)\b/],
    ['technology', /\b(technology|tech|artificial intelligence|\bai\b|software|computer|robot|cyber|digital|chip|semiconductor)\b/],
    ['health', /\b(health|medicine|medical|disease|cancer|brain|mental|virus|drug|vaccine)\b/],
    ['environment', /\b(climate|environment|biodiversity|conservation|energy|emission|ocean|wildlife|pollution)\b/],
    ['culture', /\b(culture|art|book|film|movie|music|museum|theatre|theater|literature|media|design)\b/],
    ['education', /\b(education|school|university|student|teacher|learning|library)\b/],
    ['world', /\b(world|global|international|politics|election|war|diplomacy|geopolitic)\b/]
  ]
  return rules.find(([, pattern]) => pattern.test(text))?.[0] ?? fallback
}

async function fetchFeed(feed) {
  let lastError
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
    try {
      const response = await fetch(feed.url, {
        headers: {
          'User-Agent':
            'EnglishReaderFeedCollector/1.0 (+https://github.com/1653286965-cloud/english-reader)',
          Accept: 'application/atom+xml, application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.5'
        },
        redirect: 'follow',
        signal: controller.signal
      })
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      const xml = await response.text()
      if (xml.length > 4_000_000) throw new Error('订阅响应超过体积限制')
      return xml
    } catch (error) {
      lastError = error
      if (attempt < 2) await new Promise((resolveDelay) => setTimeout(resolveDelay, 800))
    } finally {
      clearTimeout(timer)
    }
  }
  throw lastError
}

async function runPool(tasks, concurrency) {
  const results = new Array(tasks.length)
  let nextIndex = 0
  async function worker() {
    while (nextIndex < tasks.length) {
      const index = nextIndex
      nextIndex += 1
      results[index] = await tasks[index]()
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, tasks.length) }, worker))
  return results
}

async function readExistingLibrary() {
  try {
    const raw = JSON.parse(await readFile(LIBRARY_PATH, 'utf8'))
    return Array.isArray(raw.articles) ? raw.articles : []
  } catch {
    return []
  }
}

async function main() {
  const now = new Date()
  const ingestedAt = now.toISOString()
  const existing = await readExistingLibrary()
  const feedJobs = SOURCES.flatMap((source) =>
    source.feeds.map((feed) => ({ source, feed }))
  )

  const feedResults = await runPool(
    feedJobs.map(({ source, feed }) => async () => {
      try {
        const xml = await fetchFeed(feed)
        const parsed = parseFeedDocument(xml, ingestedAt)
        const articles = parsed.items
          .slice(0, 30)
          .map((item) => {
            const topic = classifyTopic(item.categories, item.title, feed.topic)
            return toArticle(item, source, feed.section, topic, ingestedAt)
          })
          .filter(isUsableArticle)
        return {
          source: source.id,
          url: feed.url,
          ok: true,
          itemCount: articles.length,
          articles
        }
      } catch (error) {
        console.warn(`[skip] ${source.id} ${feed.url}: ${error.message}`)
        return {
          source: source.id,
          url: feed.url,
          ok: false,
          error: error.message,
          itemCount: 0,
          articles: []
        }
      }
    }),
    MAX_CONCURRENCY
  )

  const incoming = feedResults.flatMap((result) => result.articles)
  let articles = mergeArticleLibraries(existing, incoming, {
    now,
    maxArticles: 120,
    maxAgeDays: 14
  })

  if (articles.length < 60) {
    console.warn(
      `[warn] Only ${articles.length} unique recent articles were collected; keeping previous 14-day entries was not enough.`
    )
  }

  const featuredIndex = articles.findIndex(
    (article) => article.kind === 'full' && article.wordCount >= 320
  )
  articles = articles.map((article, index) => ({
    ...article,
    featured: index === (featuredIndex >= 0 ? featuredIndex : 0)
  }))

  const library = {
    schemaVersion: 1,
    generatedAt: ingestedAt,
    articles
  }
  const report = {
    schemaVersion: 1,
    generatedAt: ingestedAt,
    minTarget: 60,
    articleCount: articles.length,
    sourceCount: new Set(articles.map((article) => article.source.id)).size,
    fullCount: articles.filter((article) => article.kind === 'full').length,
    briefCount: articles.filter((article) => article.kind === 'brief').length,
    feeds: feedResults.map(({ articles: ignored, ...summary }) => summary)
  }

  await mkdir(dirname(LIBRARY_PATH), { recursive: true })
  await writeFile(LIBRARY_PATH, `${JSON.stringify(library, null, 2)}\n`, 'utf8')
  await writeFile(REPORT_PATH, `${JSON.stringify(report, null, 2)}\n`, 'utf8')

  console.log(
    `Collected ${articles.length} articles (${report.fullCount} full, ${report.briefCount} brief) from ${report.sourceCount} sources.`
  )
  const failed = feedResults.filter((result) => !result.ok)
  if (failed.length) {
    console.log(`${failed.length}/${feedResults.length} feeds were unavailable and were skipped.`)
  }
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
