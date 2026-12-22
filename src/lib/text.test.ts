import { describe, expect, it } from 'vitest'
import {
  countWords,
  normalizeWord,
  splitSentences,
  tokenizeText
} from './text'

describe('text helpers', () => {
  it('keeps the original paragraph intact while making words selectable', () => {
    const paragraph = 'A “resilient” economy isn’t built overnight—but it can recover.'
    const tokens = tokenizeText(paragraph)

    expect(tokens.map((token) => token.value).join('')).toBe(paragraph)
    expect(tokens.filter((token) => token.kind === 'word').map((token) => token.value)).toEqual([
      'A',
      'resilient',
      'economy',
      'isn’t',
      'built',
      'overnight',
      'but',
      'it',
      'can',
      'recover'
    ])
  })

  it('normalizes curly apostrophes and case for dictionary lookup', () => {
    expect(normalizeWord('  Researchers’ ')).toBe("researchers'")
    expect(normalizeWord('ISN’T')).toBe("isn't")
  })

  it('splits prose into readable speech sentences without breaking common abbreviations', () => {
    const text =
      'Dr. Maya said the U.S. economy is changing. It is not a temporary shift! Will readers notice? They will.'

    expect(splitSentences(text)).toEqual([
      'Dr. Maya said the U.S. economy is changing.',
      'It is not a temporary shift!',
      'Will readers notice?',
      'They will.'
    ])
  })

  it('counts English words rather than punctuation or numbers', () => {
    expect(countWords("The world's fastest AI processors cost $2,000.")).toBe(6)
  })
})
