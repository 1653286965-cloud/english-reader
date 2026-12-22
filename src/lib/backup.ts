import type { BackupPayload } from '../types'

export const BACKUP_SCHEMA_VERSION = 1 as const

export function createEmptyBackup(
  exportedAt = new Date().toISOString()
): BackupPayload {
  return {
    schemaVersion: BACKUP_SCHEMA_VERSION,
    app: 'english-reader',
    exportedAt,
    data: {
      articles: [],
      progress: [],
      favorites: [],
      vocabulary: [],
      lookups: [],
      notes: [],
      translations: []
    }
  }
}

type ValidationResult =
  | { ok: true; backup: BackupPayload }
  | { ok: false; error: string }

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function validateBackup(raw: unknown): ValidationResult {
  if (!isRecord(raw)) return { ok: false, error: '备份文件格式不正确。' }
  if (raw.schemaVersion !== BACKUP_SCHEMA_VERSION) {
    return { ok: false, error: '备份版本不受支持，请使用当前版本导出的文件。' }
  }
  if (raw.app !== 'english-reader' || typeof raw.exportedAt !== 'string') {
    return { ok: false, error: '这不是“外刊精读”的有效备份。' }
  }
  if (!isRecord(raw.data)) return { ok: false, error: '备份缺少数据区。' }

  const requiredArrays = [
    'articles',
    'progress',
    'favorites',
    'vocabulary',
    'lookups',
    'notes',
    'translations'
  ] as const

  for (const key of requiredArrays) {
    if (!Array.isArray(raw.data[key])) {
      return { ok: false, error: `备份字段 ${key} 缺失或格式不正确。` }
    }
  }

  const notes = raw.data.notes as unknown[]
  for (const note of notes) {
    const anchor = isRecord(note) ? note.anchor : undefined
    if (
      !isRecord(note) ||
      typeof note.id !== 'string' ||
      !note.id.trim() ||
      typeof note.articleId !== 'string' ||
      !note.articleId.trim() ||
      !isRecord(anchor) ||
      !Number.isInteger(anchor.paragraphIndex) ||
      Number(anchor.paragraphIndex) < 0 ||
      typeof note.text !== 'string' ||
      !note.text.trim() ||
      typeof anchor.quote !== 'string' ||
      typeof note.createdAt !== 'string' ||
      !note.createdAt
    ) {
      return { ok: false, error: '备份中的笔记格式不正确，已停止恢复。' }
    }
  }

  const vocabulary = raw.data.vocabulary as unknown[]
  for (const entry of vocabulary) {
    if (
      !isRecord(entry) ||
      typeof entry.word !== 'string' ||
      !entry.word.trim() ||
      typeof entry.definitionZh !== 'string' ||
      !Number.isInteger(entry.lookupCount) ||
      Number(entry.lookupCount) < 1
    ) {
      return { ok: false, error: '备份中的生词记录格式不正确，已停止恢复。' }
    }
  }

  return { ok: true, backup: raw as unknown as BackupPayload }
}
