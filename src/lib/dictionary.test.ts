import { describe, expect, it } from 'vitest'
import type { DictionaryEntry } from '../types'
import {
  buildDictionaryIndex,
  findDictionaryEntry,
  getLemmaCandidates
} from './dictionary'

const entries: DictionaryEntry[] = [
  { word: 'resilient', phonetic: '/rɪˈzɪliənt/', translation: 'adj. 有韧性的；能迅速恢复的' },
  { word: 'researcher', phonetic: '/rɪˈsɜːtʃə/', translation: 'n. 研究人员' },
  { word: 'study', phonetic: '/ˈstʌdi/', translation: 'n. 研究；学习 v. 研究' },
  { word: 'run', phonetic: '/rʌn/', translation: 'v. 跑；运转' },
  { word: 'stop', phonetic: '/stɒp/', translation: 'v. 停止' }
]
const index = buildDictionaryIndex(entries)

describe('offline dictionary', () => {
  it('finds an exact common word without a network request', () => {
    expect(findDictionaryEntry('Resilient', index)).toMatchObject({
      word: 'resilient',
      translation: expect.stringContaining('有韧性')
    })
  })

  it('tries sensible singular, tense and doubled-consonant lemmas', () => {
    expect(getLemmaCandidates('researchers')).toContain('researcher')
    expect(getLemmaCandidates('studies')).toContain('study')
    expect(getLemmaCandidates('stopped')).toContain('stop')
    expect(getLemmaCandidates('running')).toContain('run')
  })

  it('falls back from an inflected form to the matching base entry', () => {
    expect(findDictionaryEntry('researchers', index)?.word).toBe('researcher')
    expect(findDictionaryEntry('studies', index)?.word).toBe('study')
    expect(findDictionaryEntry('running', index)?.word).toBe('run')
  })

  it('returns undefined for unknown words so the UI can request a contextual explanation', () => {
    expect(findDictionaryEntry('antidisestablishmentarianism', index)).toBeUndefined()
  })
})
