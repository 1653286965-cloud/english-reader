import type { DictionaryEntry } from '../types'
import { normalizeWord } from './text'

export type DictionaryIndex = Map<string, DictionaryEntry>

export function buildDictionaryIndex(entries: DictionaryEntry[]): DictionaryIndex {
  return new Map(entries.map((entry) => [normalizeWord(entry.word), entry]))
}

export function getLemmaCandidates(rawWord: string): string[] {
  const word = normalizeWord(rawWord)
  const candidates = new Set<string>()

  if (word.endsWith("'s")) candidates.add(word.slice(0, -2))
  if (word.endsWith('ies') && word.length > 4) {
    candidates.add(`${word.slice(0, -3)}y`)
  }
  if (word.endsWith('ied') && word.length > 4) {
    candidates.add(`${word.slice(0, -3)}y`)
  }
  if (word.endsWith('ves') && word.length > 4) {
    candidates.add(`${word.slice(0, -3)}f`)
    candidates.add(`${word.slice(0, -3)}fe`)
  }
  if (word.endsWith('es') && word.length > 3) {
    candidates.add(word.slice(0, -2))
    candidates.add(word.slice(0, -1))
  } else if (word.endsWith('s') && !word.endsWith('ss') && word.length > 3) {
    candidates.add(word.slice(0, -1))
  }

  if (word.endsWith('ed') && word.length > 4) {
    const stem = word.slice(0, -2)
    candidates.add(stem)
    candidates.add(`${stem}e`)
    if (stem.at(-1) === stem.at(-2)) candidates.add(stem.slice(0, -1))
  }
  if (word.endsWith('ing') && word.length > 5) {
    const stem = word.slice(0, -3)
    candidates.add(stem)
    candidates.add(`${stem}e`)
    if (stem.at(-1) === stem.at(-2)) candidates.add(stem.slice(0, -1))
  }
  if (word.endsWith('er') && word.length > 4) candidates.add(word.slice(0, -2))
  if (word.endsWith('est') && word.length > 5) candidates.add(word.slice(0, -3))
  if (word.endsWith('ly') && word.length > 4) {
    candidates.add(word.slice(0, -2))
    if (word.endsWith('ily')) candidates.add(`${word.slice(0, -3)}y`)
  }

  candidates.delete(word)
  return Array.from(candidates).filter((candidate) => candidate.length >= 2)
}

export function findDictionaryEntry(
  rawWord: string,
  index: DictionaryIndex
): DictionaryEntry | undefined {
  const word = normalizeWord(rawWord)
  const direct = index.get(word)
  if (direct) return direct

  for (const candidate of getLemmaCandidates(word)) {
    const entry = index.get(candidate)
    if (entry) return entry
  }
  return undefined
}

let indexPromise: Promise<DictionaryIndex> | null = null

export function loadDictionaryIndex(): Promise<DictionaryIndex> {
  if (!indexPromise) {
    indexPromise = fetch(`${import.meta.env.BASE_URL}data/dictionary.json`)
      .then(async (response) => {
        if (!response.ok) throw new Error('本地词典加载失败')
        const data = (await response.json()) as { entries?: DictionaryEntry[] } | DictionaryEntry[]
        return buildDictionaryIndex(Array.isArray(data) ? data : data.entries ?? [])
      })
      .catch((error) => {
        indexPromise = null
        throw error
      })
  }
  return indexPromise
}

export function resetDictionaryCacheForTests(): void {
  indexPromise = null
}
