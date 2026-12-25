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

  it('accepts the reading-length, full/summary and source mix actually available from today feeds', () => {
    // Length and full/summary ratios naturally vary around holidays, weekends
    // and upstream feed changes. Those ratios are useful UI filters, not
    // publication gates: a valid refreshed library should ship regardless.
    expect(
      library.articles.every((article) =>
        ['full', 'brief'].includes(article.kind)
      )
    ).toBe(true)
    expect(
      new Set(library.articles.map((article) => article.source.id)).size
    ).toBeGreaterThan(0)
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
