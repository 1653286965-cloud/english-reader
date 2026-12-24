import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Article, TranslationRecord } from '../types'
import {
  RelayRequestError,
  hasOutdatedTranslationStyle,
  hashText,
  requestContextExplanation,
  requestExtractedArticle,
  requestTranslationBatch,
  TRANSLATION_STYLE_VERSION,
  translateMissingParagraphs
} from './translation'

const article: Article = {
  id: 'translation-test',
  title: 'Why Cities Need More Trees',
  source: {
    id: 'test',
    name: 'Test Press',
    homepage: 'https://example.com',
    rights: 'Test only'
  },
  section: 'Environment',
  topic: 'environment',
  publishedAt: '2026-12-22T00:00:00.000Z',
  ingestedAt: '2026-12-22T01:00:00.000Z',
  kind: 'full',
  url: 'https://example.com/trees',
  wordCount: 18,
  readingMinutes: 1,
  paragraphs: [
    'Cities are planting trees.',
    'Shade reduces heat.',
    'Residents welcome the change.'
  ],
  tags: [],
  license: 'Test only',
  contentHash: 'abc'
}

const relay = { workerUrl: 'https://relay.example.com/', accessPasscode: 'study-pass' }

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('translation client', () => {
  it('flags legacy and older-style cached translations for a natural-Chinese refresh', () => {
    expect(hasOutdatedTranslationStyle([])).toBe(false)
    expect(hasOutdatedTranslationStyle([{ styleVersion: undefined }])).toBe(true)
    expect(hasOutdatedTranslationStyle([{ styleVersion: 'natural-zh-v1' }])).toBe(
      true
    )
    expect(
      hasOutdatedTranslationStyle([
        { styleVersion: TRANSLATION_STYLE_VERSION }
      ])
    ).toBe(false)
  })

  it('hashes identical text consistently and changes the hash when a paragraph changes', () => {
    expect(hashText('Shade reduces heat.')).toBe(hashText('Shade reduces heat.'))
    expect(hashText('Shade reduces heat.')).not.toBe(hashText('Shade reduces heat!'))
  })

  it('translates only missing paragraphs and saves each completed batch', async () => {
    const saved: TranslationRecord[] = []
    const request = vi.fn(async (batch: { index: number; text: string }[]) => ({
      translations: batch.map((item) => ({
        index: item.index,
        textZh: `译文：${item.text}`
      })),
      model: 'deepseek-flash',
      styleVersion: TRANSLATION_STYLE_VERSION
    }))

    const result = await translateMissingParagraphs(
      article,
      { 0: '城市正在植树。' },
      relay,
      {
        request,
        save: async (record) => {
          saved.push(record)
        }
      }
    )

    expect(request).toHaveBeenCalledTimes(1)
    expect(request.mock.calls[0][0]).toEqual([
      { index: 1, text: 'Shade reduces heat.' },
      { index: 2, text: 'Residents welcome the change.' }
    ])
    expect(result).toEqual({
      0: '城市正在植树。',
      1: '译文：Shade reduces heat.',
      2: '译文：Residents welcome the change.'
    })
    expect(saved).toHaveLength(2)
    expect(saved[0]).toMatchObject({
      articleId: article.id,
      paragraphIndex: 1,
      model: 'deepseek-flash',
      styleVersion: TRANSLATION_STYLE_VERSION
    })
  })

  it('sends the passcode only in a request header and asks for natural paragraph translation', async () => {
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body))
      expect(body.task).toBe('translate')
      expect(body.translationStyle).toBe(TRANSLATION_STYLE_VERSION)
      expect(body.paragraphs).toEqual([{ index: 1, text: 'Shade reduces heat.' }])
      expect(new Headers(init?.headers).get('X-Access-Passcode')).toBe('study-pass')
      expect(String(init?.body)).not.toContain('study-pass')
      return new Response(
        JSON.stringify({
          translations: [{ index: 1, textZh: '树荫可以降低温度。' }],
          model: 'deepseek-flash',
          styleVersion: TRANSLATION_STYLE_VERSION
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    })
    vi.stubGlobal('fetch', fetchMock)

    const response = await requestTranslationBatch(relay, article, [
      { index: 1, text: 'Shade reduces heat.' }
    ])

    expect(fetchMock).toHaveBeenCalledWith(
      'https://relay.example.com/api/translate',
      expect.objectContaining({ method: 'POST' })
    )
    expect(response.translations[0].textZh).toBe('树荫可以降低温度。')
  })

  it('can explicitly retranslate cached paragraphs when the reader asks for a fresh version', async () => {
    const request = vi.fn(async (batch: { index: number; text: string }[]) => ({
      translations: batch.map((item) => ({ index: item.index, textZh: `新译文：${item.text}` })),
      model: 'deepseek-flash',
      styleVersion: TRANSLATION_STYLE_VERSION
    }))
    const result = await translateMissingParagraphs(
      article,
      { 0: '旧译文', 1: '旧译文', 2: '旧译文' },
      relay,
      { request, save: async () => undefined, force: true }
    )

    expect(request).toHaveBeenCalledTimes(1)
    expect(request.mock.calls[0][0]).toHaveLength(3)
    expect(result[0]).toBe('新译文：Cities are planting trees.')
  })

  it('surfaces an actionable error when the free relay rejects the passcode', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(JSON.stringify({ error: '访问口令不正确' }), {
          status: 401,
          headers: { 'Content-Type': 'application/json' }
        })
      )
    )

    await expect(
      requestContextExplanation(relay, {
        word: 'resilient',
        sentence: 'The system is resilient.',
        articleTitle: 'A changing world'
      })
    ).rejects.toEqual(
      expect.objectContaining<Partial<RelayRequestError>>({
        status: 401,
        message: '访问口令不正确'
      })
    )
  })

  it('requests readable article extraction from a public URL', async () => {
    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({
          title: 'A public story',
          paragraphs: ['First paragraph.', 'Second paragraph.'],
          byline: 'Staff Writer',
          publishedAt: '2026-12-20T00:00:00.000Z'
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    )
    vi.stubGlobal('fetch', fetchMock)

    await expect(
      requestExtractedArticle(relay, 'https://example.com/news/story')
    ).resolves.toMatchObject({
      title: 'A public story',
      paragraphs: ['First paragraph.', 'Second paragraph.']
    })
  })
})
