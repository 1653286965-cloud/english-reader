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
  validateTranslatePayload,
  type ExplainPayload,
  type GrammarPayload,
  type TranslatePayload
} from './core'

interface KVNamespaceBinding {
  get(key: string): Promise<string | null>
  put(
    key: string,
    value: string,
    options?: { expirationTtl?: number }
  ): Promise<void>
}

interface Env {
  DEEPSEEK_API_KEY?: string
  ACCESS_PASSCODE?: string
  DEEPSEEK_MODEL?: string
  DEEPSEEK_API_BASE?: string
  ALLOWED_ORIGINS?: string
  QUOTA?: KVNamespaceBinding
  DAILY_REQUEST_LIMIT?: string
  DAILY_INPUT_CHAR_LIMIT?: string
  REQUESTS_PER_TEN_MINUTES?: string
  ALLOW_PUBLIC_EXTRACTION?: string
}

class HttpError extends Error {
  status: number

  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

const DEFAULT_ORIGINS = [
  'https://1653286965-cloud.github.io',
  'http://localhost:4173',
  'http://127.0.0.1:4173'
]
const memoryQuota = new Map<string, number>()

function allowedOrigins(env: Env): string[] {
  return (env.ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean)
    .concat(DEFAULT_ORIGINS)
    .filter((origin, index, all) => all.indexOf(origin) === index)
}

function originAllowed(request: Request, env: Env): boolean {
  const origin = request.headers.get('Origin')
  return !origin || allowedOrigins(env).includes(origin.replace(/\/+$/, ''))
}

function corsHeaders(origin: string | null): Record<string, string> {
  if (!origin) return {}
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type,X-Access-Passcode',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin'
  }
}

function jsonResponse(
  body: Record<string, unknown>,
  status: number,
  origin: string | null
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...corsHeaders(origin)
    }
  })
}

function base64(bytes: Uint8Array): string {
  let value = ''
  for (const byte of bytes) value += String.fromCharCode(byte)
  return btoa(value)
}

async function secureEquals(left: string, right: string): Promise<boolean> {
  const encoder = new TextEncoder()
  const [leftHash, rightHash] = await Promise.all([
    crypto.subtle.digest('SHA-256', encoder.encode(left)),
    crypto.subtle.digest('SHA-256', encoder.encode(right))
  ])
  const a = new Uint8Array(leftHash)
  const b = new Uint8Array(rightHash)
  let difference = 0
  for (let index = 0; index < a.length; index += 1) difference |= a[index] ^ b[index]
  return difference === 0
}

function beijingDate(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(new Date())
}

async function getCounter(env: Env, key: string): Promise<number> {
  if (env.QUOTA) return Number.parseInt((await env.QUOTA.get(key)) ?? '0', 10) || 0
  return memoryQuota.get(key) ?? 0
}

async function addCounter(env: Env, key: string, amount: number): Promise<void> {
  const next = (await getCounter(env, key)) + amount
  if (env.QUOTA) {
    await env.QUOTA.put(key, String(next), { expirationTtl: 172800 })
  } else {
    memoryQuota.set(key, next)
    if (memoryQuota.size > 500) {
      const firstKey = memoryQuota.keys().next().value
      if (firstKey) memoryQuota.delete(firstKey)
    }
  }
}

async function clientBucket(request: Request): Promise<string> {
  const ip = request.headers.get('CF-Connecting-IP') ?? 'unknown'
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(ip))
  return base64(new Uint8Array(digest).slice(0, 8)).replace(/[^A-Za-z0-9]/g, '')
}

async function consumeQuota(
  request: Request,
  env: Env,
  inputCharacters: number
): Promise<void> {
  const day = beijingDate()
  const requestLimit = Math.max(1, Number(env.DAILY_REQUEST_LIMIT) || 120)
  const characterLimit = Math.max(1000, Number(env.DAILY_INPUT_CHAR_LIMIT) || 240_000)
  const burstLimit = Math.max(1, Number(env.REQUESTS_PER_TEN_MINUTES) || 24)
  const tenMinuteWindow = Math.floor(Date.now() / 600_000)
  const bucket = await clientBucket(request)
  const requestsKey = `quota:requests:${day}`
  const charactersKey = `quota:characters:${day}`
  const burstKey = `quota:burst:${bucket}:${tenMinuteWindow}`
  const [requests, characters, burst] = await Promise.all([
    getCounter(env, requestsKey),
    getCounter(env, charactersKey),
    getCounter(env, burstKey)
  ])
  if (requests >= requestLimit) {
    throw new HttpError(429, '今日翻译额度已用完。额度会在北京时间次日重置，可在 Worker 环境变量中调整。')
  }
  if (characters + inputCharacters > characterLimit) {
    throw new HttpError(429, '今日输入文字额度不足。请明天再翻译，或降低 Worker 的每日额度。')
  }
  if (burst >= burstLimit) {
    throw new HttpError(429, '请求过于频繁，请等待几分钟后再试。')
  }
  await Promise.all([
    addCounter(env, requestsKey, 1),
    addCounter(env, charactersKey, inputCharacters),
    addCounter(env, burstKey, 1)
  ])
}

async function callDeepSeek(
  env: Env,
  kind: 'translate',
  payload: TranslatePayload
): Promise<{ data: Record<string, unknown>; model: string }>
async function callDeepSeek(
  env: Env,
  kind: 'explain',
  payload: ExplainPayload
): Promise<{ data: Record<string, unknown>; model: string }>
async function callDeepSeek(
  env: Env,
  kind: 'grammar',
  payload: GrammarPayload
): Promise<{ data: Record<string, unknown>; model: string }>
async function callDeepSeek(
  env: Env,
  kind: 'translate' | 'explain' | 'grammar',
  payload: TranslatePayload | ExplainPayload | GrammarPayload
): Promise<{ data: Record<string, unknown>; model: string }> {
  if (!env.DEEPSEEK_API_KEY) {
    throw new HttpError(503, 'Worker 尚未设置 DEEPSEEK_API_KEY Secret。')
  }
  const model = env.DEEPSEEK_MODEL?.trim() || 'deepseek-flash'
  const base = (env.DEEPSEEK_API_BASE?.trim() || 'https://api.deepseek.com').replace(/\/+$/, '')
  const endpoint = base.endsWith('/v1')
    ? `${base}/chat/completions`
    : `${base}/chat/completions`
  const requestBody = buildDeepSeekPayload(kind, payload as never, model)
  let lastFailure: unknown

  for (let attempt = 1; attempt <= 3; attempt += 1) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 110_000)
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${env.DEEPSEEK_API_KEY}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(requestBody),
        signal: controller.signal
      })
      if (response.ok) {
        const raw = (await response.json()) as unknown
        const data = parseDeepSeekJson(raw)
        if (kind === 'translate') {
          const translatePayload = payload as TranslatePayload
          const rawRecord = raw as {
            choices?: Array<{ finish_reason?: unknown }>
            usage?: unknown
          }
          const returned = Array.isArray(data.translations)
            ? data.translations.map((item) => {
                if (!item || typeof item !== 'object') return { type: typeof item }
                const value = item as Record<string, unknown>
                return {
                  index: value.index,
                  indexType: typeof value.index,
                  keys: Object.keys(value),
                  textLength:
                    typeof value.textZh === 'string' ? value.textZh.length : undefined
                }
              })
            : data.translations
          console.log(
            JSON.stringify({
              event: 'deepseek_translate_result',
              attempt,
              model,
              finishReason: rawRecord.choices?.[0]?.finish_reason,
              usage: rawRecord.usage,
              requested: translatePayload.paragraphs.map((paragraph) => ({
                index: paragraph.index,
                characters: paragraph.text.length
              })),
              returned
            })
          )
        }
        return { data, model }
      }

      const errorBody = await response.json().catch(() => ({})) as {
        error?: { message?: string }
      }
      if (response.status === 401) {
        throw new HttpError(502, 'DeepSeek API Key 未通过验证，请更新 Worker Secret。')
      }
      if (response.status === 402) {
        throw new HttpError(503, 'DeepSeek 账户余额不足，请充值后再试。')
      }
      if (response.status === 429 || response.status >= 500) {
        lastFailure = new HttpError(
          response.status === 429 ? 429 : 502,
          response.status === 429
            ? 'DeepSeek 请求过于频繁，请稍后重试。'
            : 'DeepSeek 服务暂时不可用，请稍后重试。'
        )
        if (attempt < 3) {
          await new Promise((resolve) => setTimeout(resolve, 500 * attempt))
          continue
        }
        throw lastFailure
      }
      const detail = String(errorBody.error?.message ?? '').slice(0, 140)
      throw new HttpError(502, detail ? `DeepSeek 拒绝了请求：${detail}` : 'DeepSeek 拒绝了请求。')
    } catch (error) {
      if (error instanceof HttpError) {
        if (error.status === 429 || error.status === 502) lastFailure = error
        if (attempt === 3 || (error.status !== 429 && error.status !== 502)) throw error
      } else {
        lastFailure = new HttpError(504, '连接 DeepSeek 超时或网络异常，请稍后重试。')
        if (attempt === 3) throw lastFailure
      }
      await new Promise((resolve) => setTimeout(resolve, 500 * attempt))
    } finally {
      clearTimeout(timer)
    }
  }
  throw lastFailure instanceof Error ? lastFailure : new HttpError(502, 'DeepSeek 调用失败。')
}

function normalizedTranslations(
  data: Record<string, unknown>,
  requested: TranslatePayload['paragraphs']
): Array<{ index: number; textZh: string }> {
  let normalized: ReturnType<typeof normalizeTranslationPayload>
  try {
    normalized = normalizeTranslationPayload(data, requested)
  } catch (error) {
    throw new HttpError(
      502,
      error instanceof Error ? error.message : 'DeepSeek 返回格式不正确。'
    )
  }
  if (normalized.missingIndexes.length) {
    throw new HttpError(
      502,
      `DeepSeek 漏掉了第 ${normalized.missingIndexes[0] + 1} 段译文，请重试。`
    )
  }
  return normalized.translations
}

async function translate(
  rawBody: unknown,
  request: Request,
  env: Env
): Promise<Record<string, unknown>> {
  const validation = validateTranslatePayload(rawBody)
  if (!validation.ok) throw new HttpError(400, validation.error)
  const payload = validation.value
  await consumeQuota(
    request,
    env,
    payload.paragraphs.reduce((sum, paragraph) => sum + paragraph.text.length, 0)
  )
  const { data, model } = await callDeepSeek(env, 'translate', payload as never)
  return {
    translations: normalizedTranslations(data, payload.paragraphs),
    model,
    styleVersion: TRANSLATION_STYLE_VERSION
  }
}

async function explain(
  rawBody: unknown,
  request: Request,
  env: Env
): Promise<Record<string, unknown>> {
  const validation = validateExplainPayload(rawBody)
  if (!validation.ok) throw new HttpError(400, validation.error)
  const payload = validation.value
  await consumeQuota(request, env, payload.word.length + payload.sentence.length)
  const { data, model } = await callDeepSeek(env, 'explain', payload as never)
  const contextualMeaning =
    typeof data.contextualMeaning === 'string' ? data.contextualMeaning.trim() : ''
  if (!contextualMeaning) {
    throw new HttpError(502, 'DeepSeek 没有返回有效的语境释义，请重试。')
  }
  return {
    explanation: {
      word: payload.word,
      contextualMeaning,
      partOfSpeech: typeof data.partOfSpeech === 'string' ? data.partOfSpeech.trim() : '',
      collocation: typeof data.collocation === 'string' ? data.collocation.trim() : '',
      explanation: typeof data.explanation === 'string' ? data.explanation.trim() : '',
      example: typeof data.example === 'string' ? data.example.trim() : ''
    },
    model
  }
}

async function grammar(
  rawBody: unknown,
  request: Request,
  env: Env
): Promise<Record<string, unknown>> {
  const validation = validateGrammarPayload(rawBody)
  if (!validation.ok) throw new HttpError(400, validation.error)
  const payload = validation.value
  await consumeQuota(
    request,
    env,
    payload.article.title.length +
      payload.sentence.length +
      payload.context.previous.length +
      payload.context.next.length
  )
  const { data, model } = await callDeepSeek(env, 'grammar', payload)
  let analysis
  try {
    analysis = normalizeGrammarAnalysis(data, payload.sentence)
  } catch (error) {
    throw new HttpError(
      502,
      error instanceof Error ? error.message : 'DeepSeek 返回的语法结构无法使用。'
    )
  }
  return {
    analysis,
    model,
    styleVersion: GRAMMAR_STYLE_VERSION
  }
}

async function fetchPublicHtml(startUrl: string): Promise<{ html: string; finalUrl: string }> {
  let current = normalizePublicUrl(startUrl)
  for (let redirectCount = 0; redirectCount <= 4; redirectCount += 1) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 25_000)
    let response: Response
    try {
      response = await fetch(current, {
        method: 'GET',
        redirect: 'manual',
        headers: {
          Accept: 'text/html,application/xhtml+xml;q=0.9',
          'User-Agent': 'EnglishReaderExtractor/1.0 (+personal reading import)'
        },
        signal: controller.signal
      })
    } catch {
      throw new HttpError(502, '无法访问该公开链接，请检查链接或改用“粘贴全文”。')
    } finally {
      clearTimeout(timer)
    }
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('Location')
      if (!location) throw new HttpError(502, '来源返回了无法跟随的重定向。')
      if (redirectCount === 4) throw new HttpError(502, '来源重定向次数过多。')
      current = normalizePublicUrl(new URL(location, current).toString())
      continue
    }
    if (!response.ok) {
      const message =
        response.status === 401 || response.status === 403
          ? '该页面需要登录或禁止自动访问，请使用“粘贴全文”。'
          : response.status === 404
            ? '公开链接不存在（404）。'
            : `来源页面暂时不可访问（HTTP ${response.status}）。`
      throw new HttpError(422, message)
    }
    const contentType = response.headers.get('Content-Type')?.toLowerCase() ?? ''
    if (!contentType.includes('text/html') && !contentType.includes('application/xhtml+xml')) {
      throw new HttpError(415, '该链接不是普通 HTML 文章页面。')
    }
    const contentLength = Number(response.headers.get('Content-Length') ?? '0')
    if (contentLength > 5_000_000) throw new HttpError(413, '页面超过 5 MB，已停止提取。')
    const html = await response.text()
    if (html.length > 5_000_000) throw new HttpError(413, '页面超过 5 MB，已停止提取。')
    return { html, finalUrl: normalizePublicUrl(response.url || current) }
  }
  throw new HttpError(502, '来源重定向次数过多。')
}

async function extract(rawBody: unknown, request: Request, env: Env): Promise<Record<string, unknown>> {
  if (env.ALLOW_PUBLIC_EXTRACTION === 'false') {
    throw new HttpError(403, '公开链接提取已在 Worker 设置中关闭，请使用“粘贴全文”。')
  }
  if (
    !rawBody ||
    typeof rawBody !== 'object' ||
    typeof (rawBody as { url?: unknown }).url !== 'string'
  ) {
    throw new HttpError(400, '缺少要提取的公开链接。')
  }
  const url = (rawBody as { url: string }).url.trim()
  normalizePublicUrl(url)
  await consumeQuota(request, env, 500)
  const { html, finalUrl } = await fetchPublicHtml(url)
  try {
    return extractReadableArticle(html, finalUrl) as unknown as Record<string, unknown>
  } catch (error) {
    throw new HttpError(422, error instanceof Error ? error.message : '页面正文提取失败。')
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url)
    const origin = request.headers.get('Origin')

    if (!originAllowed(request, env)) {
      return jsonResponse({ error: '该网页来源未获准访问此 Worker。' }, 403, null)
    }
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders(origin) })
    }
    if (url.pathname === '/health' && request.method === 'GET') {
      return jsonResponse(
        {
          ok: true,
          service: 'english-reader-relay',
          model: env.DEEPSEEK_MODEL?.trim() || 'deepseek-flash',
          configured: Boolean(env.DEEPSEEK_API_KEY && env.ACCESS_PASSCODE),
          quotaBinding: Boolean(env.QUOTA)
        },
        200,
        origin
      )
    }
    if (request.method !== 'POST') {
      return jsonResponse({ error: '只支持 POST 请求。' }, 405, origin)
    }
    if (!env.ACCESS_PASSCODE) {
      return jsonResponse({ error: 'Worker 尚未设置 ACCESS_PASSCODE Secret。' }, 503, origin)
    }
    const suppliedPasscode = request.headers.get('X-Access-Passcode') ?? ''
    if (!(await secureEquals(suppliedPasscode, env.ACCESS_PASSCODE))) {
      return jsonResponse({ error: '访问口令不正确。' }, 401, origin)
    }

    try {
      let rawBody: unknown
      try {
        rawBody = await request.json()
      } catch {
        throw new HttpError(400, '请求正文不是有效的 JSON。')
      }
      let result: Record<string, unknown>
      if (url.pathname === '/api/translate') {
        result = await translate(rawBody, request, env)
      } else if (url.pathname === '/api/grammar') {
        result = await grammar(rawBody, request, env)
      } else if (url.pathname === '/api/explain') {
        result = await explain(rawBody, request, env)
      } else if (url.pathname === '/api/extract') {
        result = await extract(rawBody, request, env)
      } else {
        throw new HttpError(404, '接口不存在。')
      }
      return jsonResponse(result, 200, origin)
    } catch (error) {
      if (error instanceof HttpError) {
        return jsonResponse({ error: error.message }, error.status, origin)
      }
      console.error('Unhandled relay error', error)
      return jsonResponse({ error: '服务暂时不可用，请稍后重试。' }, 500, origin)
    }
  }
}
