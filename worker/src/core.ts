export interface TranslatePayload {
  article: {
    id?: string
    title: string
    source?: string
    url?: string
  }
  paragraphs: Array<{ index: number; text: string }>
}

export interface ExplainPayload {
  word: string
  sentence: string
  articleTitle: string
}

export type ValidationResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: string }

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function validateTranslatePayload(raw: unknown): ValidationResult<TranslatePayload> {
  if (!isRecord(raw) || !isRecord(raw.article) || !Array.isArray(raw.paragraphs)) {
    return { ok: false, error: '翻译请求格式不正确。' }
  }
  const title = typeof raw.article.title === 'string' ? raw.article.title.trim() : ''
  if (!title || title.length > 320) {
    return { ok: false, error: '文章标题缺失或过长。' }
  }
  if (raw.paragraphs.length < 1 || raw.paragraphs.length > 12) {
    return { ok: false, error: '每次只能翻译 1–12 个段落。' }
  }
  const seen = new Set<number>()
  const paragraphs: TranslatePayload['paragraphs'] = []
  let totalCharacters = 0
  for (const item of raw.paragraphs) {
    if (!isRecord(item)) return { ok: false, error: '段落格式不正确。' }
    const index = item.index
    const text = typeof item.text === 'string' ? item.text.trim() : ''
    if (
      !Number.isInteger(index) ||
      Number(index) < 0 ||
      Number(index) > 100_000 ||
      seen.has(Number(index))
    ) {
      return { ok: false, error: '段落下标无效或重复。' }
    }
    if (!text || text.length > 5000) {
      return { ok: false, error: '单段正文为空或超过 5000 字符。' }
    }
    seen.add(Number(index))
    totalCharacters += text.length
    paragraphs.push({ index: Number(index), text })
  }
  if (totalCharacters > 24_000) {
    return { ok: false, error: '本批翻译文字超过 24000 字符，请减少段落数量。' }
  }
  return {
    ok: true,
    value: {
      article: {
        id: typeof raw.article.id === 'string' ? raw.article.id.slice(0, 200) : undefined,
        title,
        source:
          typeof raw.article.source === 'string'
            ? raw.article.source.slice(0, 160)
            : undefined,
        url: typeof raw.article.url === 'string' ? raw.article.url.slice(0, 1000) : undefined
      },
      paragraphs
    }
  }
}

export function validateExplainPayload(raw: unknown): ValidationResult<ExplainPayload> {
  if (!isRecord(raw)) return { ok: false, error: '语境释义请求格式不正确。' }
  const word = typeof raw.word === 'string' ? raw.word.trim() : ''
  const sentence = typeof raw.sentence === 'string' ? raw.sentence.trim() : ''
  const articleTitle =
    typeof raw.articleTitle === 'string' ? raw.articleTitle.trim().slice(0, 320) : ''
  if (!word || word.length > 80) return { ok: false, error: '单词无效或过长。' }
  if (!sentence || sentence.length > 1800) {
    return { ok: false, error: '语境句子缺失或过长。' }
  }
  return { ok: true, value: { word, sentence, articleTitle } }
}

function isPrivateIpv4(hostname: string): boolean {
  if (!/^\d{1,3}(?:\.\d{1,3}){3}$/.test(hostname)) return false
  const parts = hostname.split('.').map(Number)
  if (parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return true
  const [a, b] = parts
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 192 && b === 0) ||
    (a === 198 && (b === 18 || b === 19)) ||
    (a === 198 && b === 51 && parts[2] === 100) ||
    (a === 203 && b === 0 && parts[2] === 113) ||
    a >= 224
  )
}

function isPrivateIpv6(hostname: string): boolean {
  const value = hostname.replace(/^\[|\]$/g, '').toLowerCase()
  if (!value.includes(':')) return false
  return (
    value === '::' ||
    value === '::1' ||
    value.startsWith('fc') ||
    value.startsWith('fd') ||
    value.startsWith('fe8') ||
    value.startsWith('fe9') ||
    value.startsWith('fea') ||
    value.startsWith('feb') ||
    value.startsWith('ff') ||
    value.startsWith('::ffff:')
  )
}

export function normalizePublicUrl(rawUrl: string): string {
  let parsed: URL
  try {
    parsed = new URL(rawUrl)
  } catch {
    throw new Error('链接格式不正确。')
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new Error('只支持公开的 HTTP 或 HTTPS 页面。')
  }
  if (parsed.username || parsed.password) {
    throw new Error('链接中不能包含用户名或密码。')
  }
  const hostname = parsed.hostname.toLowerCase().replace(/\.$/, '')
  if (
    !hostname ||
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal') ||
    hostname === 'metadata.google.internal' ||
    isPrivateIpv4(hostname) ||
    isPrivateIpv6(hostname) ||
    (!hostname.includes('.') && !hostname.includes(':') && !hostname.startsWith('['))
  ) {
    throw new Error('出于安全考虑，不能访问本机、内网或云元数据地址。')
  }
  parsed.hash = ''
  return parsed.toString()
}

const TRANSLATION_SYSTEM_PROMPT = `You are a careful bilingual editor translating English journalism and public-interest writing into Simplified Chinese for an advanced English learner.

Translate every supplied paragraph into natural, idiomatic Simplified Chinese:
- Preserve the original meaning, nuance, tone and level of certainty. Do not add or omit information.
- Do not translate word-for-word when the result sounds stiff. Rewrite smoothly while staying faithful.
- Keep people, organisations, places and product names in English at first mention when that helps recognition; add a concise Chinese gloss only when genuinely useful.
- Keep terminology consistent across all paragraphs. Preserve numbers, dates, units and quotations accurately.
- If the English is already a fragment or headline, translate it naturally as a headline or fragment.
- Return strict JSON only, with this exact shape: {"translations":[{"index":0,"text":"..."}]}.
- Include every requested index exactly once. Never wrap the JSON in Markdown fences.`

const EXPLANATION_SYSTEM_PROMPT = `You explain difficult English vocabulary to a Chinese-speaking intermediate or advanced learner.
Use the supplied sentence and article title to determine the word's meaning in this exact context, not merely its most common dictionary sense.
Return strict JSON only with this shape:
{"word":"...","contextualMeaning":"简洁自然的中文语境义","partOfSpeech":"词性（可中文或英文缩写）","collocation":"有用搭配，若无则为空字符串","explanation":"一两句中文说明为何这样理解","example":"一个简短自然的英文例句"}
Do not include Markdown fences or extra commentary.`

export function buildDeepSeekPayload(
  kind: 'translate',
  payload: TranslatePayload,
  model?: string
): Record<string, unknown>
export function buildDeepSeekPayload(
  kind: 'explain',
  payload: ExplainPayload,
  model?: string
): Record<string, unknown>
export function buildDeepSeekPayload(
  kind: 'translate' | 'explain',
  payload: TranslatePayload | ExplainPayload,
  model?: string
): Record<string, unknown>
export function buildDeepSeekPayload(
  kind: 'translate' | 'explain',
  payload: TranslatePayload | ExplainPayload,
  model = 'deepseek-flash'
): Record<string, unknown> {
  const isTranslate = kind === 'translate'
  const userContent = isTranslate
    ? JSON.stringify(payload)
    : JSON.stringify(payload)
  return {
    model,
    messages: [
      {
        role: 'system',
        content: isTranslate ? TRANSLATION_SYSTEM_PROMPT : EXPLANATION_SYSTEM_PROMPT
      },
      { role: 'user', content: userContent }
    ],
    response_format: { type: 'json_object' },
    thinking: { type: 'disabled' },
    temperature: 0.2,
    max_tokens: isTranslate ? 6000 : 900,
    stream: false
  }
}

export function parseDeepSeekJson(response: unknown): Record<string, unknown> {
  if (!isRecord(response) || !Array.isArray(response.choices)) {
    throw new Error('DeepSeek 返回格式不正确。')
  }
  const first = response.choices[0]
  if (!isRecord(first) || !isRecord(first.message) || typeof first.message.content !== 'string') {
    throw new Error('DeepSeek 没有返回可解析的内容。')
  }
  let content = first.message.content.trim()
  if (content.startsWith('```')) {
    content = content.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '')
  }
  const start = content.indexOf('{')
  const end = content.lastIndexOf('}')
  if (start >= 0 && end > start) content = content.slice(start, end + 1)
  let parsed: unknown
  try {
    parsed = JSON.parse(content)
  } catch {
    throw new Error('DeepSeek 返回的 JSON 无法解析。')
  }
  if (!isRecord(parsed)) throw new Error('DeepSeek 返回的数据不是对象。')
  return parsed
}

export function normalizeTranslationPayload(
  data: Record<string, unknown>,
  requested: Array<{ index: number; text?: string }>
): {
  translations: Array<{ index: number; textZh: string }>
  missingIndexes: number[]
} {
  if (!Array.isArray(data.translations)) {
    throw new Error('DeepSeek 没有按约定返回 translations 数组。')
  }

  const byIndex = new Map<number, string>()
  for (const item of data.translations) {
    if (!item || typeof item !== 'object') continue
    const value = item as Record<string, unknown>
    if (!Number.isInteger(value.index)) continue
    const translated =
      typeof value.textZh === 'string' && value.textZh.trim()
        ? value.textZh.trim()
        : typeof value.text === 'string' && value.text.trim()
          ? value.text.trim()
          : ''
    if (translated) byIndex.set(Number(value.index), translated)
  }

  const translations: Array<{ index: number; textZh: string }> = []
  const missingIndexes: number[] = []
  for (const paragraph of requested) {
    const textZh = byIndex.get(paragraph.index)
    if (textZh) translations.push({ index: paragraph.index, textZh })
    else missingIndexes.push(paragraph.index)
  }
  return { translations, missingIndexes }
}

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  quot: '"',
  apos: "'",
  lt: '<',
  gt: '>',
  nbsp: ' ',
  ndash: '–',
  mdash: '—',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  hellip: '…'
}

function decodeHtml(value: string): string {
  return value
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => {
      const code = Number.parseInt(hex, 16)
      return Number.isFinite(code) && code <= 0x10ffff ? String.fromCodePoint(code) : ''
    })
    .replace(/&#(\d+);/g, (_, decimal: string) => {
      const code = Number.parseInt(decimal, 10)
      return Number.isFinite(code) && code <= 0x10ffff ? String.fromCodePoint(code) : ''
    })
    .replace(/&([a-z]+);/gi, (entity, name: string) => NAMED_ENTITIES[name.toLowerCase()] ?? entity)
}

function attributesOf(tag: string): Record<string, string> {
  const attributes: Record<string, string> = {}
  for (const match of tag.matchAll(/([A-Za-z:_-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
    attributes[match[1].toLowerCase()] = decodeHtml(match[2] ?? match[3] ?? '')
  }
  return attributes
}

function findMeta(html: string, acceptedNames: string[]): string | undefined {
  for (const match of html.matchAll(/<meta\b[^>]*>/gi)) {
    const attributes = attributesOf(match[0])
    const key = (attributes.property ?? attributes.name ?? attributes.itemprop ?? '').toLowerCase()
    if (acceptedNames.includes(key) && attributes.content?.trim()) {
      return attributes.content.trim()
    }
  }
  return undefined
}

function stripTags(value: string): string {
  return decodeHtml(value.replace(/<[^>]*>/g, ' '))
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function bestArticleRegion(html: string): string {
  const cleaned = html.replace(
    /<(script|style|noscript|svg|template|nav|footer|aside|form)\b[^>]*>[\s\S]*?<\/\1>/gi,
    ' '
  )
  const articles = Array.from(cleaned.matchAll(/<article\b[^>]*>([\s\S]*?)<\/article>/gi)).map(
    (match) => match[1]
  )
  if (articles.length) {
    return articles.sort((a, b) => stripTags(b).length - stripTags(a).length)[0]
  }
  const main = cleaned.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1]
  if (main) return main
  return cleaned.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i)?.[1] ?? cleaned
}

export interface ExtractedArticle {
  title: string
  paragraphs: string[]
  byline?: string
  siteName?: string
  publishedAt?: string
  excerpt?: string
}

export function extractReadableArticle(rawHtml: string, finalUrl: string): ExtractedArticle {
  const html = rawHtml.slice(0, 5_000_000)
  const region = bestArticleRegion(html)
  const seen = new Set<string>()
  const paragraphs = Array.from(region.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi))
    .map((match) => stripTags(match[1]))
    .filter((text) => text.length >= 40)
    .filter(
      (text) =>
        !/^(subscribe|sign up|newsletter|cookie|advertisement|share this|read more|related:)/i.test(text)
    )
    .filter((text) => {
      const key = text.toLowerCase()
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
    .slice(0, 90)

  const totalWords = paragraphs.join(' ').match(/[A-Za-z]+(?:['’\-][A-Za-z]+)*/g)?.length ?? 0
  if (paragraphs.length === 0 || totalWords < 45) {
    throw new Error('该页面没有提取到足够的可读正文，可能受登录或付费墙限制，请使用“粘贴全文”。')
  }

  const fallbackTitle =
    stripTags(html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? '') ||
    stripTags(region.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1] ?? '') ||
    new URL(finalUrl).hostname
  const byline =
    findMeta(html, ['author', 'article:author', 'byl']) ||
    undefined
  const publishedRaw = findMeta(html, [
    'article:published_time',
    'date',
    'pubdate',
    'publish-date'
  ])
  const publishedTimestamp = publishedRaw ? Date.parse(publishedRaw) : Number.NaN
  const siteName =
    findMeta(html, ['og:site_name', 'application-name']) ||
    new URL(finalUrl).hostname.replace(/^www\./, '')
  const excerpt = findMeta(html, ['og:description', 'description']) || paragraphs[0]

  return {
    title:
      findMeta(html, ['og:title', 'twitter:title']) ||
      fallbackTitle.replace(/\s+[|–—-]\s+[^|–—-]{2,45}$/, '').trim(),
    paragraphs,
    byline,
    siteName,
    publishedAt: Number.isFinite(publishedTimestamp)
      ? new Date(publishedTimestamp).toISOString()
      : undefined,
    excerpt
  }
}
