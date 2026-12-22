export interface WordToken {
  kind: 'word'
  value: string
  normalized: string
  start: number
  end: number
}

export interface PlainToken {
  kind: 'text'
  value: string
  start: number
  end: number
}

export type TextToken = WordToken | PlainToken

const WORD_PATTERN = /[A-Za-z]+(?:['’-][A-Za-z]+)*/g
const ABBREVIATIONS = new Set([
  'mr',
  'mrs',
  'ms',
  'dr',
  'prof',
  'sr',
  'jr',
  'st',
  'vs',
  'etc',
  'e.g',
  'i.e',
  'u.s',
  'u.k',
  'no'
])

export function normalizeWord(value: string): string {
  return value.trim().toLowerCase().replaceAll('’', "'")
}

export function tokenizeText(text: string): TextToken[] {
  const tokens: TextToken[] = []
  let cursor = 0

  for (const match of text.matchAll(WORD_PATTERN)) {
    const start = match.index ?? 0
    if (start > cursor) {
      tokens.push({
        kind: 'text',
        value: text.slice(cursor, start),
        start: cursor,
        end: start
      })
    }
    const value = match[0]
    tokens.push({
      kind: 'word',
      value,
      normalized: normalizeWord(value),
      start,
      end: start + value.length
    })
    cursor = start + value.length
  }

  if (cursor < text.length) {
    tokens.push({
      kind: 'text',
      value: text.slice(cursor),
      start: cursor,
      end: text.length
    })
  }

  return tokens
}

export function splitSentences(text: string): string[] {
  const normalized = text.replace(/\s+/g, ' ').trim()
  if (!normalized) return []

  const sentences: string[] = []
  let start = 0

  for (let index = 0; index < normalized.length; index += 1) {
    const char = normalized[index]
    if (!/[.!?]/.test(char)) continue

    let end = index + 1
    while (end < normalized.length && /[.!?]/.test(normalized[end])) end += 1
    while (end < normalized.length && /["'”’)]/.test(normalized[end])) end += 1

    if (end < normalized.length && !/\s/.test(normalized[end])) {
      index = end - 1
      continue
    }

    const candidate = normalized.slice(start, end).trim()
    const lastWord = (candidate.match(/([A-Za-z.]+)\.$/) || [])[1]?.toLowerCase()
    const nextChar = normalized.slice(end).match(/\S/)?.[0]

    if (
      char === '.' &&
      lastWord &&
      (ABBREVIATIONS.has(lastWord) || /^[a-z]$/i.test(lastWord.split('.').at(-1) ?? '')) &&
      nextChar
    ) {
      index = end - 1
      continue
    }

    sentences.push(candidate)
    start = end
    while (start < normalized.length && /\s/.test(normalized[start])) start += 1
    index = start - 1
  }

  const remainder = normalized.slice(start).trim()
  if (remainder) sentences.push(remainder)
  return sentences
}

export function countWords(text: string): number {
  return Array.from(text.matchAll(WORD_PATTERN)).length
}

export function estimateReadingMinutes(wordCount: number): number {
  return Math.max(1, Math.round(wordCount / 220))
}
