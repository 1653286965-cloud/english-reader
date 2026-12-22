import { splitSentences } from './text'

export interface SpeechSentence {
  globalIndex: number
  paragraphIndex: number
  sentenceIndex: number
  text: string
}

export function buildSpeechQueue(paragraphs: string[]): SpeechSentence[] {
  const queue: SpeechSentence[] = []
  paragraphs.forEach((paragraph, paragraphIndex) => {
    splitSentences(paragraph).forEach((text, sentenceIndex) => {
      queue.push({
        globalIndex: queue.length,
        paragraphIndex,
        sentenceIndex,
        text
      })
    })
  })
  return queue
}

export function clampSpeechRate(rate: number): number {
  if (!Number.isFinite(rate)) return 0.9
  return Math.min(2, Math.max(0.5, Math.round(rate * 100) / 100))
}
