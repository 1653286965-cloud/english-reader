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

export interface GrammarPayload {
  article: {
    id?: string
    title: string
    source?: string
  }
  sentence: string
  context: {
    previous: string
    next: string
  }
}

export type GrammarLayer = 'core' | 'modifier' | 'logic'

export interface GrammarAnalysis {
  gistZh: string
  skeleton: Array<{ label: string; text: string }>
  segments: Array<{ text: string; role: GrammarLayer; function: string }>
  notes: Array<{ title: string; quote: string; explanationZh: string }>
  ambiguities: string[]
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

export function validateGrammarPayload(raw: unknown): ValidationResult<GrammarPayload> {
  if (
    !isRecord(raw) ||
    !isRecord(raw.article) ||
    !isRecord(raw.context)
  ) {
    return { ok: false, error: '语法解析请求格式不正确。' }
  }
  const title =
    typeof raw.article.title === 'string' ? raw.article.title.trim() : ''
  const sentence =
    typeof raw.sentence === 'string' ? raw.sentence.trim() : ''
  const previous =
    typeof raw.context.previous === 'string'
      ? raw.context.previous.trim()
      : ''
  const next =
    typeof raw.context.next === 'string' ? raw.context.next.trim() : ''
  if (!title || title.length > 320) {
    return { ok: false, error: '文章标题缺失或过长。' }
  }
  if (!sentence || sentence.length > 1800) {
    return { ok: false, error: '待解析句子缺失或超过 1800 字符。' }
  }
  if (previous.length > 1800 || next.length > 1800) {
    return { ok: false, error: '语法上下文超过 1800 字符。' }
  }
  if (title.length + sentence.length + previous.length + next.length > 5000) {
    return { ok: false, error: '语法解析请求超过 5000 字符。' }
  }
  return {
    ok: true,
    value: {
      article: {
        id:
          typeof raw.article.id === 'string'
            ? raw.article.id.slice(0, 200)
            : undefined,
        title,
        source:
          typeof raw.article.source === 'string'
            ? raw.article.source.slice(0, 160)
            : undefined
      },
      sentence,
      context: { previous, next }
    }
  }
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

export const TRANSLATION_STYLE_VERSION = 'natural-zh-v2'

const TRANSLATION_SYSTEM_PROMPT = `你是资深英中新闻编译，为中文读者把英语新闻和公共议题文章译成自然、准确的简体中文。读者英语基础不错，但需要的是可以直接理解的中文参考译文，不是保留英语语序的逐词对应。

每段都必须按以下顺序处理（只在内部完成，不要输出分析过程）：
1. 先判断谁做了什么、谁被怎样了、发生了什么、什么时候发生、与前后事件是什么关系。特别注意新闻导语、省略句、被动语态、同位语、后置修饰和分词结构。
2. 再按中文叙事习惯重新组织信息：先交代必要的主语、时间和背景，再落到核心事件；必要时拆成两个或三个短句。不要按英文原来的从句次序把定语一层层塞进“的”字结构。
3. 最后检查中文是否像母语编辑会写的新闻中文。删掉翻译腔、重复主语和生硬量词，但不能改变事实、因果、范围、时态、语气或确定性。

硬性要求：
- 只译，不解释，不总结，不添加原文没有的信息。被动句在施事不明时不要擅自补出施事者。
- 长句可拆分，相邻短句可合并；合并或拆分都不得改变逻辑关系。
- 人物、机构、公司、产品名可保留英文，并在真正有助理解时首次附中文；国家、城市和国际组织的通用中文名直接使用自然中文名。
- 数字、日期、单位、引语、否定、比较和可能性强弱必须准确。术语在各段之间保持一致。
- headline、standfirst、无动词短语也要译成中文新闻标题或导语，不硬补原文没有的谓语。

反例（错误，保留了英语语序，还把 ceasefire 的量词译错）：
"Missile and drone strikes launched hours before Moscow and Kyiv scheduled to begin first of three holiday ceasefires"
→ “在莫斯科与基辅预定开始三个节日停火中的第一轮前数小时，导弹和无人机袭击……”
正确思路：先还原“莫斯科与基辅原定开始三轮节日停火中的第一轮”，再交代“第一轮开始前数小时发生袭击”，把两层信息拆开。
参考译法：“莫斯科和基辅原定开启三轮节日停火中的第一轮，但在第一轮停火开始前数小时，导弹和无人机袭击已经发生。”

另一个例子：
"Russia pounded Ukraine with missiles and drones overnight into Wednesday afternoon, plunging Kyiv into darkness and killing at least 10 people, hours before a Christmas truce was scheduled to take effect."
应按中文习惯把停火时间关系放到合适位置并拆分结果，而不是保留 overnight into 和 hours before 的英文线性顺序。可译为：“距离圣诞停火预定生效只剩数小时，俄罗斯从夜间到周三下午持续用导弹和无人机猛烈袭击乌克兰，导致基辅陷入黑暗，并造成至少 10 人死亡。”

只返回严格 JSON，格式必须为：{"translations":[{"index":0,"text":"..."}]}
每个请求的 index 必须恰好出现一次。不要使用 Markdown 代码块，不要输出 JSON 之外的任何文字。`

const EXPLANATION_SYSTEM_PROMPT = `You explain difficult English vocabulary to a Chinese-speaking intermediate or advanced learner.
Use the supplied sentence and article title to determine the word's meaning in this exact context, not merely its most common dictionary sense.
Return strict JSON only with this shape:
{"word":"...","contextualMeaning":"简洁自然的中文语境义","partOfSpeech":"词性（可中文或英文缩写）","collocation":"有用搭配，若无则为空字符串","explanation":"一两句中文说明为何这样理解","example":"一个简短自然的英文例句"}
Do not include Markdown fences or extra commentary.`

export const GRAMMAR_STYLE_VERSION = 'grammar-zh-v1'

const GRAMMAR_SYSTEM_PROMPT = `你是耐心、准确的英语句法老师，为一位已经能阅读多数外刊、但不是语法研究者的中文读者解析英语句子。解释必须服务于“看懂这句话”，不要堆砌考试术语，也不要把它变成语法选择题。

只分析给定的当前句，并用文章标题、前一句和后一句辅助判断指代、时态与逻辑关系。不要总结整篇文章，不要添加原文没有的事实。

内部按以下顺序分析，只输出最终 JSON：
1. 先判断当前句在讲什么，并用自然中文写一句 gistZh。它是帮助理解的中文直解，不必逐词对应。
2. 找到句子主干：主语、谓语、宾语或表语。新闻标题、导语和无动词短语可能是省略句，此时可补出语法位置，但 label 必须注明“省略”，不能把补出的内容冒充原文事实。
3. 把原句按连续片段切开。每个片段明确属于 core（主干核心）、modifier（定语、状语、同位语等修饰）或 logic（连接词、从句引导词等逻辑标记）。同一片段可以是一个词、短语或从句。segments 的 text 按顺序拼回后必须与当前句完全一致，只能使用原文，不得纠正拼写、改标点、省略或改写。
4. 用 notes 解释真正影响理解的成分：它修饰谁、补充什么信息、造成什么时间/原因/结果/转折/条件关系。可以出现“定语从句”“现在分词”等名称，但必须同时用平白中文说明它在本句中的实际作用。最多 6 条。
5. 被动语态施事者不明时不得补出施事者。确实存在两种合理解析时才填写 ambiguities，每条说明另一种理解及判断依据；最多 3 条。没有歧义必须返回空数组。

返回严格 JSON，不要 Markdown 代码块，不要额外文字，结构如下：
{
  "gistZh": "一句自然中文直解",
  "skeleton": [{"label":"主语","text":"原文片段或标明省略的语法成分"}],
  "segments": [{"text":"原文连续片段","role":"core","function":"主语"}],
  "notes": [{"title":"时间范围","quote":"原文片段","explanationZh":"平白解释"}],
  "ambiguities": []
}
skeleton 至少 1 项、最多 8 项；segments 至少 1 项。role 只能是 core、modifier、logic。`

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
  kind: 'grammar',
  payload: GrammarPayload,
  model?: string
): Record<string, unknown>
export function buildDeepSeekPayload(
  kind: 'translate' | 'explain' | 'grammar',
  payload: TranslatePayload | ExplainPayload | GrammarPayload,
  model?: string
): Record<string, unknown>
export function buildDeepSeekPayload(
  kind: 'translate' | 'explain' | 'grammar',
  payload: TranslatePayload | ExplainPayload | GrammarPayload,
  model = 'deepseek-flash'
): Record<string, unknown> {
  const systemPrompt =
    kind === 'translate'
      ? TRANSLATION_SYSTEM_PROMPT
      : kind === 'grammar'
        ? GRAMMAR_SYSTEM_PROMPT
        : EXPLANATION_SYSTEM_PROMPT
  return {
    model,
    messages: [
      {
        role: 'system',
        content: systemPrompt
      },
      { role: 'user', content: JSON.stringify(payload) }
    ],
    response_format: { type: 'json_object' },
    thinking: { type: 'disabled' },
    temperature: kind === 'grammar' ? 0.1 : 0.2,
    max_tokens: kind === 'translate' ? 6000 : kind === 'grammar' ? 3200 : 900,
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

function normalizedSentenceText(value: string): string {
  return value.replace(/\s+/g, ' ').trim()
}

export function normalizeGrammarAnalysis(
  data: Record<string, unknown>,
  sentence: string
): GrammarAnalysis {
  const gistZh =
    typeof data.gistZh === 'string' ? data.gistZh.trim() : ''
  if (!gistZh || gistZh.length > 1200) {
    throw new Error('语法解析没有返回有效的 gistZh。')
  }
  if (
    !Array.isArray(data.skeleton) ||
    data.skeleton.length < 1 ||
    data.skeleton.length > 8
  ) {
    throw new Error('语法解析的 skeleton 数量不正确。')
  }
  const skeleton = data.skeleton.map((item) => {
    if (!isRecord(item)) throw new Error('语法主干项格式不正确。')
    const label = typeof item.label === 'string' ? item.label.trim() : ''
    const text = typeof item.text === 'string' ? item.text.trim() : ''
    if (!label || label.length > 40 || !text || text.length > 240) {
      throw new Error('语法主干项缺少 label 或 text。')
    }
    return { label, text }
  })
  if (
    !Array.isArray(data.segments) ||
    data.segments.length < 1 ||
    data.segments.length > 100
  ) {
    throw new Error('语法解析的 segments 数量不正确。')
  }
  const roles = new Set<GrammarLayer>(['core', 'modifier', 'logic'])
  const segments = data.segments.map((item) => {
    if (!isRecord(item)) throw new Error('语法片段格式不正确。')
    const text = typeof item.text === 'string' ? item.text : ''
    const role =
      typeof item.role === 'string' && roles.has(item.role as GrammarLayer)
        ? (item.role as GrammarLayer)
        : null
    const functionName =
      typeof item.function === 'string' ? item.function.trim() : ''
    if (!text || text.length > 1800 || !role || !functionName || functionName.length > 120) {
      throw new Error('语法片段包含未知角色或空说明。')
    }
    return { text, role, function: functionName }
  })
  if (
    normalizedSentenceText(segments.map((segment) => segment.text).join('')) !==
    normalizedSentenceText(sentence)
  ) {
    throw new Error('语法片段无法按顺序完整还原原句。')
  }
  if (!Array.isArray(data.notes) || data.notes.length > 6) {
    throw new Error('语法解析的 notes 数量不正确。')
  }
  const notes = data.notes.map((item) => {
    if (!isRecord(item)) throw new Error('语法说明格式不正确。')
    const title = typeof item.title === 'string' ? item.title.trim() : ''
    const quote = typeof item.quote === 'string' ? item.quote.trim() : ''
    const explanationZh =
      typeof item.explanationZh === 'string' ? item.explanationZh.trim() : ''
    if (
      !title ||
      title.length > 80 ||
      !quote ||
      quote.length > 360 ||
      !explanationZh ||
      explanationZh.length > 700
    ) {
      throw new Error('语法说明缺少标题、引用或解释。')
    }
    return { title, quote, explanationZh }
  })
  const rawAmbiguities = data.ambiguities ?? []
  if (!Array.isArray(rawAmbiguities) || rawAmbiguities.length > 3) {
    throw new Error('语法解析的 ambiguities 数量不正确。')
  }
  const ambiguities = rawAmbiguities.map((item) => {
    if (typeof item !== 'string' || !item.trim() || item.length > 500) {
      throw new Error('语法歧义说明格式不正确。')
    }
    return item.trim()
  })
  return { gistZh, skeleton, segments, notes, ambiguities }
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
