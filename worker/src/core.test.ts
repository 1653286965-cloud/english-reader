import { describe, expect, it } from 'vitest'
import {
  buildDeepSeekPayload,
  extractReadableArticle,
  GRAMMAR_STYLE_VERSION,
  normalizeGrammarAnalysis,
  normalizeTranslationPayload,
  normalizePublicUrl,
  parseDeepSeekJson,
  TRANSLATION_STYLE_VERSION,
  validateExplainPayload,
  validateGrammarPayload,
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

  it('validates bounded grammar requests with adjacent context', () => {
    expect(
      validateGrammarPayload({
        article: { id: 'a1', title: 'A changing world', source: 'Daily Source' },
        sentence: 'Russia pounded Ukraine with missiles and drones.',
        context: { previous: 'Earlier sentence.', next: 'Later sentence.' }
      })
    ).toMatchObject({
      ok: true,
      value: {
        sentence: 'Russia pounded Ukraine with missiles and drones.',
        context: { previous: 'Earlier sentence.', next: 'Later sentence.' }
      }
    })
    expect(
      validateGrammarPayload({
        article: { title: 'Title' },
        sentence: 'A'.repeat(1801),
        context: { previous: '', next: '' }
      })
    ).toMatchObject({ ok: false })
    expect(
      validateGrammarPayload({
        article: { title: 'Title' },
        sentence: 'A sentence.',
        context: { previous: 'B'.repeat(1801), next: '' }
      })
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
  it('requests a plain-Chinese grammar breakdown and strict source coverage', () => {
    const payload = buildDeepSeekPayload(
      'grammar',
      {
        article: { id: 'a1', title: 'A changing city', source: 'Daily Source' },
        sentence: 'Russia pounded Ukraine with missiles and drones.',
        context: { previous: '', next: '' }
      },
      'deepseek-flash'
    ) as {
      temperature: number
      max_tokens: number
      messages: Array<{ content: string }>
    }
    expect(GRAMMAR_STYLE_VERSION).toBe('grammar-zh-v1')
    expect(payload.temperature).toBe(0.1)
    expect(payload.max_tokens).toBe(3200)
    expect(payload.messages[0].content).toContain('只分析给定的当前句')
    expect(payload.messages[0].content).toContain('必须与当前句完全一致')
    expect(payload.messages[0].content).toContain('省略句')
    expect(payload.messages[0].content).toContain('ambiguities')
  })

  it('normalizes grammar segments that fully cover the source sentence', () => {
    expect(
      normalizeGrammarAnalysis(
        {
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
              function: '方式状语'
            },
            { text: '.', role: 'core', function: '标点' }
          ],
          notes: [
            {
              title: '袭击手段',
              quote: 'with missiles and drones',
              explanationZh: '说明使用的武器。'
            }
          ],
          ambiguities: []
        },
        'Russia pounded Ukraine with missiles and drones.'
      )
    ).toMatchObject({
      gistZh: '俄罗斯用导弹和无人机袭击了乌克兰。',
      segments: expect.arrayContaining([
        expect.objectContaining({ role: 'modifier', function: '方式状语' })
      ])
    })
  })

  it('rejects grammar output with unknown roles or rewritten source text', () => {
    const valid = {
      gistZh: '俄罗斯袭击乌克兰。',
      skeleton: [{ label: '主语', text: 'Russia' }],
      segments: [
        { text: 'Russia', role: 'core', function: '主语' },
        { text: ' attacked Ukraine.', role: 'modifier', function: '谓语和宾语' }
      ],
      notes: [],
      ambiguities: []
    }
    expect(() =>
      normalizeGrammarAnalysis(valid, 'Russia attacked Ukraine.')
    ).not.toThrow()
    expect(() =>
      normalizeGrammarAnalysis(
        { ...valid, gistZh: '俄罗斯袭击了乌克兰。' },
        'Russia attacked Ukraine.'
      )
    ).not.toThrow()
    expect(() =>
      normalizeGrammarAnalysis(
        {
          ...valid,
          segments: [
            { text: 'Russia', role: 'subject', function: '主语' },
            { text: ' attacked Ukraine.', role: 'core', function: '谓语' }
          ]
        },
        'Russia attacked Ukraine.'
      )
    ).toThrow(/未知角色/)
    expect(() =>
      normalizeGrammarAnalysis(
        {
          ...valid,
          segments: [
            { text: 'Russia', role: 'core', function: '主语' },
            { text: ' attacked Ukraine!', role: 'core', function: '谓语' }
          ]
        },
        'Russia attacked Ukraine.'
      )
    ).toThrow(/还原原句/)
  })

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
