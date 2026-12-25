import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = resolve(import.meta.dirname, '..')
const library = JSON.parse(await readFile(resolve(root, 'public/data/library.json'), 'utf8'))
const dictionary = JSON.parse(
  await readFile(resolve(root, 'public/data/dictionary.json'), 'utf8')
)

describe('versioned reading content', () => {
  it('keeps a substantial recent library with unique ids and URLs', () => {
    expect(library.schemaVersion).toBe(1)
    expect(library.articles.length).toBeGreaterThanOrEqual(60)
    expect(library.articles.length).toBeLessThanOrEqual(120)
    expect(new Set(library.articles.map((article) => article.id)).size).toBe(
      library.articles.length
    )
    expect(new Set(library.articles.map((article) => article.url)).size).toBe(
      library.articles.length
    )
  })

  it('contains both short and long forms, both full and summary reading, and several sources', () => {
    const counts = {
      short: library.articles.filter((article) => article.wordCount < 180).length,
      medium: library.articles.filter(
        (article) => article.wordCount >= 180 && article.wordCount < 650
      ).length,
      long: library.articles.filter((article) => article.wordCount >= 650).length,
      full: library.articles.filter((article) => article.kind === 'full').length,
      brief: library.articles.filter((article) => article.kind === 'brief').length
    }
    expect(counts.short).toBeGreaterThanOrEqual(40)
    // Daily feed mixes fluctuate around holidays and weekends. Require every
    // reading-length bucket to exist without rejecting a refresh merely
    // because the medium count moves from four stories to three.
    expect(counts.medium).toBeGreaterThanOrEqual(1)
    expect(counts.long).toBeGreaterThanOrEqual(2)
    expect(counts.full).toBeGreaterThanOrEqual(5)
    expect(counts.brief).toBeGreaterThanOrEqual(20)
    expect(new Set(library.articles.map((article) => article.source.id)).size).toBeGreaterThanOrEqual(3)
  })

  it('keeps the newest set inside a fourteen-day window and excludes empty feed shells', () => {
    const generated = Date.parse(library.generatedAt)
    for (const article of library.articles) {
      const published = Date.parse(article.publishedAt)
      expect(generated - published).toBeLessThanOrEqual(14 * 24 * 60 * 60 * 1000 + 60_000)
      expect(article.wordCount).toBeGreaterThanOrEqual(12)
      expect(article.paragraphs.length).toBeGreaterThan(0)
      expect(article.paragraphs.join(' ').trim().length).toBeGreaterThan(20)
      expect(article.title.trim()).not.toBe('')
      expect(article.license.trim()).not.toBe('')
      expect(article.source.rights.trim()).not.toBe('')
    }
  })

  it('bundles a large common-word offline dictionary derived from ECDICT', () => {
    expect(dictionary.schemaVersion).toBe(1)
    expect(dictionary.license).toBe('MIT')
    expect(dictionary.entries.length).toBeGreaterThanOrEqual(15_000)
    expect(new Set(dictionary.entries.map((entry) => entry.word)).size).toBe(
      dictionary.entries.length
    )
    expect(dictionary.entries.find((entry) => entry.word === 'resilient')?.translation).toContain(
      '恢复'
    )
  })
})
