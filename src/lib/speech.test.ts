import { describe, expect, it } from 'vitest'
import { buildSpeechQueue, clampSpeechRate } from './speech'

describe('speech helpers', () => {
  it('builds a continuous sentence queue with paragraph anchors', () => {
    expect(
      buildSpeechQueue([
        'First sentence. Second sentence!',
        'Third paragraph asks a question?'
      ])
    ).toEqual([
      {
        globalIndex: 0,
        paragraphIndex: 0,
        sentenceIndex: 0,
        text: 'First sentence.'
      },
      {
        globalIndex: 1,
        paragraphIndex: 0,
        sentenceIndex: 1,
        text: 'Second sentence!'
      },
      {
        globalIndex: 2,
        paragraphIndex: 1,
        sentenceIndex: 0,
        text: 'Third paragraph asks a question?'
      }
    ])
  })

  it('clamps playback speed to the supported range', () => {
    expect(clampSpeechRate(0.1)).toBe(0.5)
    expect(clampSpeechRate(3)).toBe(2)
    expect(clampSpeechRate(0.9)).toBe(0.9)
  })
})
