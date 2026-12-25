import type {
  Article,
  ContextualExplanation,
  TranslationRecord
} from '../types'
import { saveTranslation } from './db'

export interface RelayConfig {
  workerUrl: string
  accessPasscode: string
}

export interface ParagraphInput {
  index: number
  text: string
}

export interface TranslationBatchResponse {
  translations: Array<{ index: number; textZh: string }>
  model: string
  styleVersion?: string
}

export const TRANSLATION_STYLE_VERSION = 'natural-zh-v2'

export function hasOutdatedTranslationStyle(
  records: Array<Pick<TranslationRecord, 'styleVersion'>>
): boolean {
  return records.some(
    (record) => record.styleVersion !== TRANSLATION_STYLE_VERSION
  )
}

export interface ExtractedArticleResult {
  title: string
  paragraphs: string[]
  byline?: string
  siteName?: string
  publishedAt?: string
  excerpt?: string
}

export class RelayRequestError extends Error {
  status: number

  constructor(message: string, status = 0) {
    super(message)
    this.name = 'RelayRequestError'
    this.status = status
  }
}

export function hashText(text: string): string {
  let hash = 0x811c9dc5
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193)
  }
  return (hash >>> 0).toString(16).padStart(8, '0')
}

export function chunkParagraphs(
  paragraphs: string[],
  size = 6,
  startAt = 0
): ParagraphInput[][] {
  const items = paragraphs.map((text, offset) => ({ index: startAt + offset, text }))
  const chunks: ParagraphInput[][] = []
  for (let index = 0; index < items.length; index += size) {
    chunks.push(items.slice(index, index + size))
  }
  return chunks
}

function normalizeWorkerUrl(workerUrl: string): string {
  return workerUrl.trim().replace(/\/+$/, '')
}

function assertRelayConfigured(config: RelayConfig): void {
  if (!normalizeWorkerUrl(config.workerUrl) || !config.accessPasscode.trim()) {
    throw new RelayRequestError('请先在“设置”中填写 Cloudflare Worker 地址和访问口令。')
  }
}

export async function postRelay<T>(
  config: RelayConfig,
  path: string,
  body: Record<string, unknown>,
  timeoutMs: number
): Promise<T> {
  assertRelayConfigured(config)
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)

  let response: Response
  try {
    response = await fetch(`${normalizeWorkerUrl(config.workerUrl)}${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Access-Passcode': config.accessPasscode
      },
      body: JSON.stringify(body),
      signal: controller.signal
    })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new RelayRequestError('云端请求超时，请稍后重试。')
    }
    throw new RelayRequestError('无法连接翻译服务，请检查网络和 Worker 地址。')
  } finally {
    clearTimeout(timer)
  }

  const raw = await response.text()
  let data: Record<string, unknown> = {}
  try {
    data = raw ? (JSON.parse(raw) as Record<string, unknown>) : {}
  } catch {
    data = {}
  }

  if (!response.ok) {
    const message =
      typeof data.error === 'string'
        ? data.error
        : `翻译服务返回错误（HTTP ${response.status}）`
    throw new RelayRequestError(message, response.status)
  }
  return data as T
}

export function requestTranslationBatch(
  config: RelayConfig,
  article: Pick<Article, 'id' | 'title' | 'source' | 'url'>,
  paragraphs: ParagraphInput[]
): Promise<TranslationBatchResponse> {
  return postRelay<TranslationBatchResponse>(
    config,
    '/api/translate',
    {
      task: 'translate',
      translationStyle: TRANSLATION_STYLE_VERSION,
      article: {
        id: article.id,
        title: article.title,
        source: article.source.name,
        url: article.url
      },
      paragraphs
    },
    120_000
  )
}

export function requestContextExplanation(
  config: RelayConfig,
  payload: {
    word: string
    sentence: string
    articleTitle: string
  }
): Promise<{ explanation: ContextualExplanation; model: string }> {
  return postRelay(
    config,
    '/api/explain',
    { task: 'explain', ...payload },
    45_000
  )
}

export function requestExtractedArticle(
  config: RelayConfig,
  url: string
): Promise<ExtractedArticleResult> {
  return postRelay(config, '/api/extract', { task: 'extract', url }, 45_000)
}

interface TranslateOptions {
  request?: (
    batch: ParagraphInput[]
  ) => Promise<TranslationBatchResponse>
  save?: (record: TranslationRecord) => Promise<void>
  onProgress?: (completed: number, total: number) => void
  force?: boolean
}

export async function translateMissingParagraphs(
  article: Article,
  cached: Record<number, string>,
  config: RelayConfig,
  options: TranslateOptions = {}
): Promise<Record<number, string>> {
  const result = options.force ? {} : { ...cached }
  const missing = article.paragraphs
    .map((text, index) => ({ index, text }))
    .filter((paragraph) => options.force || !result[paragraph.index]?.trim())
  const request =
    options.request ??
    ((batch: ParagraphInput[]) => requestTranslationBatch(config, article, batch))
  const save = options.save ?? saveTranslation

  for (let offset = 0; offset < missing.length; offset += 6) {
    const batch = missing.slice(offset, offset + 6)
    const response = await request(batch)
    const byIndex = new Map(
      response.translations.map((translation) => [translation.index, translation.textZh])
    )

    for (const paragraph of batch) {
      const textZh = byIndex.get(paragraph.index)?.trim()
      if (!textZh) {
        throw new RelayRequestError(`第 ${paragraph.index + 1} 段没有返回译文，请重试。`)
      }
      result[paragraph.index] = textZh
      await save({
        articleId: article.id,
        paragraphIndex: paragraph.index,
        sourceHash: hashText(paragraph.text),
        textZh,
        model: response.model || 'deepseek-flash',
        styleVersion: response.styleVersion || 'unversioned',
        createdAt: new Date().toISOString()
      })
    }
    options.onProgress?.(Math.min(offset + batch.length, missing.length), missing.length)
  }

  return result
}
