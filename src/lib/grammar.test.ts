import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  createGrammarCacheKey,
  createGrammarContextHash,
  GRAMMAR_STYLE_VERSION,
  normalizeGrammarAnalysis,
  requestGrammarAnalysis
} from './grammar'

const validAnalysis = {
  gistZh: '俄罗斯用导弹和无人机袭击了乌克兰。',
  skeleton: [
    { label: '主语', text: 'Russia' },
    { label: '谓语', text: 'pounded' },
    { label: '宾语', text: 'Ukraine' }
  ],
  segments: [
    { text: 'Russia', role: 'core', function: '主语' },
    { text: ' pounded', role: 'core', function: '谓语' },
    { text: ' Ukraine', role: 'core', function: '宾语' },
    {
      text: ' with missiles and drones',
      role: 'modifier',
      function: '方式与工具状语'
    },
    { text: '.', role: 'core', function: '标点' }
  ],
  notes: [
    {
      title: '说明袭击手段',
      quote: 'with missiles and drones',
      explanationZh: '说明俄罗斯实施袭击所用的武器。'
    }
  ],
  ambiguities: []
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('grammar analysis client', () => {
  it('changes the cache key when the sentence, context or style changes', () => {
    const context = { previous: 'Before.', next: 'After.' }
    const base = createGrammarCacheKey('a1', 'Current sentence.', context)
    expect(base).toContain(GRAMMAR_STYLE_VERSION)
    expect(
      createGrammarCacheKey('a1', 'Another sentence.', context)
    ).not.toBe(base)
    expect(
      createGrammarCacheKey('a1', 'Current sentence.', {
        previous: 'Different.',
        next: 'After.'
      })
    ).not.toBe(base)
    expect(createGrammarContextHash('Current sentence.', context)).toHaveLength(
      8
    )
  })

  it('accepts complete analysis and rejects rewritten source segments', () => {
    expect(
      normalizeGrammarAnalysis(
        validAnalysis,
        'Russia pounded Ukraine with missiles and drones.'
      )
    ).toMatchObject({
      gistZh: validAnalysis.gistZh,
      notes: validAnalysis.notes
    })
    expect(() =>
      normalizeGrammarAnalysis(
        {
          ...validAnalysis,
          segments: validAnalysis.segments.map((segment, index) =>
            index === validAnalysis.segments.length - 1
              ? { ...segment, text: '!' }
              : segment
          )
        },
        'Russia pounded Ukraine with missiles and drones.'
      )
    ).toThrow(/还原原句/)
    expect(() =>
      normalizeGrammarAnalysis(
        {
          ...validAnalysis,
          segments: [
            { text: 'Russia', role: 'subject', function: '主语' },
            {
              text: ' pounded Ukraine with missiles and drones.',
              role: 'core',
              function: '谓语'
            }
          ]
        },
        'Russia pounded Ukraine with missiles and drones.'
      )
    ).toThrow(/未知角色/)
  })

  it('sends only the selected sentence context and keeps the passcode in headers', async () => {
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body))
      expect(body).toEqual({
        task: 'grammar',
        article: { id: 'a1', title: 'A changing world', source: 'Daily Source' },
        sentence: 'Russia pounded Ukraine with missiles and drones.',
        context: { previous: 'Earlier sentence.', next: 'Later sentence.' }
      })
      expect(new Headers(init?.headers).get('X-Access-Passcode')).toBe(
        'study-pass'
      )
      expect(String(init?.body)).not.toContain('study-pass')
      return new Response(
        JSON.stringify({
          analysis: validAnalysis,
          model: 'deepseek-flash',
          styleVersion: GRAMMAR_STYLE_VERSION
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    })
    vi.stubGlobal('fetch', fetchMock)

    const result = await requestGrammarAnalysis(
      { workerUrl: 'https://relay.example.com/', accessPasscode: 'study-pass' },
      {
        article: { id: 'a1', title: 'A changing world', source: 'Daily Source' },
        sentence: 'Russia pounded Ukraine with missiles and drones.',
        context: { previous: 'Earlier sentence.', next: 'Later sentence.' }
      }
    )
    expect(fetchMock).toHaveBeenCalledWith(
      'https://relay.example.com/api/grammar',
      expect.objectContaining({ method: 'POST' })
    )
    expect(result.analysis.gistZh).toBe(validAnalysis.gistZh)
  })
})
