import type {
  Article,
  GrammarAnalysis,
  GrammarLayer
} from '../types'
import {
  hashText,
  postRelay,
  type RelayConfig
} from './translation'

export const GRAMMAR_STYLE_VERSION = 'grammar-zh-v1'

export interface GrammarContext {
  previous: string
  next: string
}

export interface GrammarRequestPayload {
  article: {
    id: string
    title: string
    source: string
  }
  sentence: string
  context: GrammarContext
}

interface GrammarResponse {
  analysis: unknown
  model?: string
  styleVersion?: string
}

function normalizeSpace(value: string): string {
  return value.replace(/\s+/g, ' ').trim()
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function createGrammarContextHash(
  sentence: string,
  context: GrammarContext
): string {
  return hashText(
    [
      normalizeSpace(context.previous),
      normalizeSpace(sentence),
      normalizeSpace(context.next)
    ].join('\n')
  )
}

export function createGrammarCacheKey(
  articleId: string,
  sentence: string,
  context: GrammarContext
): string {
  return `grammar:${GRAMMAR_STYLE_VERSION}:${hashText(
    [articleId, createGrammarContextHash(sentence, context)].join('\n')
  )}`
}

export function normalizeGrammarAnalysis(
  raw: unknown,
  sentence: string
): GrammarAnalysis {
  if (!isRecord(raw)) throw new Error('语法解析返回格式不正确。')
  const gistZh = typeof raw.gistZh === 'string' ? raw.gistZh.trim() : ''
  if (!gistZh || gistZh.length > 1200) {
    throw new Error('语法解析缺少中文直解。')
  }
  if (
    !Array.isArray(raw.skeleton) ||
    raw.skeleton.length < 1 ||
    raw.skeleton.length > 8
  ) {
    throw new Error('语法解析缺少句子主干。')
  }
  const skeleton = raw.skeleton.map((item) => {
    if (!isRecord(item)) throw new Error('语法主干项格式不正确。')
    const label = typeof item.label === 'string' ? item.label.trim() : ''
    const text = typeof item.text === 'string' ? item.text.trim() : ''
    if (!label || !text || label.length > 40 || text.length > 240) {
      throw new Error('语法主干项不完整。')
    }
    return { label, text }
  })
  if (
    !Array.isArray(raw.segments) ||
    raw.segments.length < 1 ||
    raw.segments.length > 100
  ) {
    throw new Error('语法解析缺少原句片段。')
  }
  const roles = new Set<GrammarLayer>(['core', 'modifier', 'logic'])
  const segments = raw.segments.map((item) => {
    if (!isRecord(item)) throw new Error('语法片段格式不正确。')
    const text = typeof item.text === 'string' ? item.text : ''
    const role =
      typeof item.role === 'string' && roles.has(item.role as GrammarLayer)
        ? (item.role as GrammarLayer)
        : null
    const functionName =
      typeof item.function === 'string' ? item.function.trim() : ''
    if (!text || !role || !functionName || functionName.length > 120) {
      throw new Error('语法片段包含未知角色或空说明。')
    }
    return { text, role, function: functionName }
  })
  if (
    normalizeSpace(segments.map((segment) => segment.text).join('')) !==
    normalizeSpace(sentence)
  ) {
    throw new Error('语法片段无法完整还原原句，请重试。')
  }
  if (!Array.isArray(raw.notes) || raw.notes.length > 6) {
    throw new Error('语法说明数量不正确。')
  }
  const notes = raw.notes.map((item) => {
    if (!isRecord(item)) throw new Error('语法说明格式不正确。')
    const title = typeof item.title === 'string' ? item.title.trim() : ''
    const quote = typeof item.quote === 'string' ? item.quote.trim() : ''
    const explanationZh =
      typeof item.explanationZh === 'string' ? item.explanationZh.trim() : ''
    if (!title || !quote || !explanationZh) {
      throw new Error('语法说明缺少内容。')
    }
    return { title, quote, explanationZh }
  })
  const rawAmbiguities = raw.ambiguities ?? []
  if (!Array.isArray(rawAmbiguities) || rawAmbiguities.length > 3) {
    throw new Error('语法歧义说明格式不正确。')
  }
  const ambiguities = rawAmbiguities.map((item) => {
    if (typeof item !== 'string' || !item.trim()) {
      throw new Error('语法歧义说明格式不正确。')
    }
    return item.trim()
  })
  return { gistZh, skeleton, segments, notes, ambiguities }
}

export async function requestGrammarAnalysis(
  config: RelayConfig,
  payload: GrammarRequestPayload
): Promise<{ analysis: GrammarAnalysis; model: string }> {
  const response = await postRelay<GrammarResponse>(
    config,
    '/api/grammar',
    {
      task: 'grammar',
      article: payload.article,
      sentence: payload.sentence,
      context: payload.context
    },
    60_000
  )
  if (
    response.styleVersion &&
    response.styleVersion !== GRAMMAR_STYLE_VERSION
  ) {
    throw new Error('语法解析规则版本不匹配，请刷新应用后重试。')
  }
  return {
    analysis: normalizeGrammarAnalysis(response.analysis, payload.sentence),
    model: response.model || 'deepseek-flash'
  }
}

export function grammarRequestFromArticle(
  article: Pick<Article, 'id' | 'title' | 'source'>,
  sentence: string,
  context: GrammarContext
): GrammarRequestPayload {
  return {
    article: {
      id: article.id,
      title: article.title,
      source: article.source.name
    },
    sentence,
    context
  }
}
