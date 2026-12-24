import { describe, expect, it } from 'vitest'
import {
  buildDeepSeekPayload,
  extractReadableArticle,
  normalizeTranslationPayload,
  normalizePublicUrl,
  parseDeepSeekJson,
  TRANSLATION_STYLE_VERSION,
  validateExplainPayload,
  validateTranslatePayload
} from './core'

describe('worker request validation', () => {
  it('accepts a bounded paragraph batch and preserves paragraph indexes', () => {
    expect(
      validateTranslatePayload({
        task: 'translate',
        article: {
          id: 'a1',
          title: 'A changing city',
          source: 'Daily Source',
          url: 'https://example.com/a1'
        },
        paragraphs: [
          { index: 0, text: 'First paragraph.' },
          { index: 1, text: 'Second paragraph.' }
        ]
      })
    ).toMatchObject({
      ok: true,
      value: {
        article: { title: 'A changing city' },
        paragraphs: [
          { index: 0, text: 'First paragraph.' },
          { index: 1, text: 'Second paragraph.' }
        ]
      }
    })
  })

  it('rejects empty, oversized and duplicate translation indexes', () => {
    expect(
      validateTranslatePayload({
        task: 'translate',
        article: { title: 'Title' },
        paragraphs: []
      })
    ).toMatchObject({ ok: false })
    expect(
      validateTranslatePayload({
        task: 'translate',
        article: { title: 'Title' },
        paragraphs: [{ index: 0, text: 'A'.repeat(5001) }]
      })
    ).toMatchObject({ ok: false })
    expect(
      validateTranslatePayload({
        task: 'translate',
        article: { title: 'Title' },
        paragraphs: [
          { index: 0, text: 'One.' },
          { index: 0, text: 'Duplicate.' }
        ]
      })
    ).toMatchObject({ ok: false })
  })

  it('requires a word and sentence for contextual explanations', () => {
    expect(
      validateExplainPayload({
        word: 'resilient',
        sentence: 'The system is resilient.',
        articleTitle: 'A changing world'
      })
    ).toMatchObject({ ok: true })
    expect(
      validateExplainPayload({ word: '', sentence: 'No word.', articleTitle: '' })
    ).toMatchObject({ ok: false })
  })
})

describe('worker URL safety', () => {
  it.each([
    'http://localhost:3000/article',
    'http://127.0.0.1/secret',
    'http://10.0.0.8/admin',
    'http://192.168.1.4/',
    'http://169.254.169.254/latest/meta-data/',
    'http://[::1]/',
    'http://metadata.google.internal/computeMetadata/v1/',
    'file:///etc/passwd',
    'https://user:password@example.com/story'
  ])('rejects %s', (candidate) => {
    expect(() => normalizePublicUrl(candidate)).toThrow()
  })

  it('accepts an ordinary public HTTPS article URL', () => {
    expect(normalizePublicUrl('https://example.com/news/story?utm_source=rss')).toBe(
      'https://example.com/news/story?utm_source=rss'
    )
  })
})

describe('DeepSeek Flash prompts', () => {
  it('uses the flash model, JSON output and explicit Chinese recasting rules', () => {
    const payload = buildDeepSeekPayload(
      'translate',
      {
        article: { id: 'a1', title: 'A changing city', source: 'Daily Source', url: '' },
        paragraphs: [{ index: 3, text: 'Cities are planting more trees.' }]
      },
      'deepseek-flash'
    ) as {
      model: string
      thinking: unknown
      response_format: unknown
      messages: Array<{ content: string }>
    }

    expect(payload.model).toBe('deepseek-flash')
    expect(payload.thinking).toEqual({ type: 'disabled' })
    expect(payload.response_format).toEqual({ type: 'json_object' })
    expect(TRANSLATION_STYLE_VERSION).toBe('natural-zh-v2')
    expect(payload.messages[0].content).toContain('先判断谁做了什么')
    expect(payload.messages[0].content).toContain('不要按英文原来的从句次序')
    expect(payload.messages[0].content).toContain('三个节日停火')
    expect(payload.messages[0].content).toContain('三轮节日停火')
    expect(payload.messages[0].content).toContain('不要输出分析过程')
    expect(payload.messages[1].content).toContain('"index":3')
  })

  it('extracts JSON even when a model wraps it in a Markdown code fence', () => {
    const response = {
      choices: [
        {
          message: {
            content:
              '```json\n{"translations":[{"index":0,"textZh":"城市正在种树。"}]}\n```'
          }
        }
      ]
    }
    expect(parseDeepSeekJson(response)).toEqual({
      translations: [{ index: 0, textZh: '城市正在种树。' }]
    })
  })

  it('accepts DeepSeek Flash output that uses text instead of textZh', () => {
    const result = normalizeTranslationPayload(
      {
        translations: [
          { index: 6, text: '第六段译文。' },
          { index: 7, text: '第七段译文。' }
        ]
      },
      [{ index: 6, text: 'Paragraph six.' }, { index: 7, text: 'Paragraph seven.' }]
    )

    expect(result).toEqual({
      translations: [
        { index: 6, textZh: '第六段译文。' },
        { index: 7, textZh: '第七段译文。' }
      ],
      missingIndexes: []
    })
  })

  it('keeps compatibility with the original textZh response field', () => {
    const result = normalizeTranslationPayload(
      { translations: [{ index: 0, textZh: '兼容旧格式。' }] },
      [{ index: 0, text: 'Compatibility.' }]
    )

    expect(result.translations).toEqual([{ index: 0, textZh: '兼容旧格式。' }])
    expect(result.missingIndexes).toEqual([])
  })
})

describe('public page extraction', () => {
  it('extracts readable article metadata and paragraphs while dropping navigation and scripts', () => {
    const html = `<!doctype html>
      <html>
        <head>
          <title>Fallback title</title>
          <meta property="og:title" content="Why cities need more trees">
          <meta property="og:site_name" content="Public Press">
          <meta property="article:published_time" content="2026-12-20T08:00:00Z">
          <meta name="author" content="Ada Writer">
          <script>window.bad = "not article text";</script>
        </head>
        <body>
          <nav><p>Home World Business Subscribe Sign in</p></nav>
          <article>
            <h1>Why cities need more trees</h1>
            <p>${'Cities are planting more trees to cool streets and improve public health. '.repeat(3)}</p>
            <p>${'Researchers found that shade can reduce heat stress for residents during summer. '.repeat(3)}</p>
          </article>
          <footer><p>Copyright and newsletter links.</p></footer>
        </body>
      </html>`

    const result = extractReadableArticle(html, 'https://example.com/news/trees')
    expect(result.title).toBe('Why cities need more trees')
    expect(result.siteName).toBe('Public Press')
    expect(result.byline).toBe('Ada Writer')
    expect(result.publishedAt).toBe('2026-12-20T08:00:00.000Z')
    expect(result.paragraphs).toHaveLength(2)
    expect(result.paragraphs.join(' ')).not.toContain('window.bad')
    expect(result.paragraphs.join(' ')).not.toContain('Subscribe')
  })

  it('rejects a page that contains too little article text', () => {
    expect(() =>
      extractReadableArticle(
        '<html><body><nav><p>Home About Sign in</p></nav><p>Please subscribe.</p></body></html>',
        'https://example.com/paywall'
      )
    ).toThrow(/正文/)
  })
})
