import type { AnnotationRecord, BackupPayload } from '../types'

export const BACKUP_SCHEMA_VERSION = 2 as const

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
      translations: [],
      annotations: []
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
  if (raw.schemaVersion !== 1 && raw.schemaVersion !== BACKUP_SCHEMA_VERSION) {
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

  const rawAnnotations = raw.schemaVersion === 1 ? [] : raw.data.annotations
  if (!Array.isArray(rawAnnotations)) {
    return { ok: false, error: '备份中的圈画标注字段缺失或格式不正确。' }
  }
  const validColors = new Set(['coral', 'blue', 'green', 'amber'])
  for (const annotation of rawAnnotations) {
    if (!isRecord(annotation)) {
      return { ok: false, error: '备份中的圈画标注格式不正确，已停止恢复。' }
    }
    const validBase =
      typeof annotation.id === 'string' &&
      Boolean(annotation.id.trim()) &&
      typeof annotation.articleId === 'string' &&
      Boolean(annotation.articleId.trim()) &&
      Number.isInteger(annotation.paragraphIndex) &&
      Number(annotation.paragraphIndex) >= 0 &&
      typeof annotation.color === 'string' &&
      validColors.has(annotation.color) &&
      typeof annotation.createdAt === 'string' &&
      Boolean(annotation.createdAt) &&
      typeof annotation.updatedAt === 'string' &&
      Boolean(annotation.updatedAt)
    if (!validBase) {
      return { ok: false, error: '备份中的圈画标注格式不正确，已停止恢复。' }
    }
    if (annotation.type === 'stroke') {
      const coordinateSpaceValid =
        annotation.coordinateSpace === undefined ||
        annotation.coordinateSpace === 'article'
      const widthValid =
        annotation.width === undefined ||
        (typeof annotation.width === 'number' &&
          Number.isFinite(annotation.width) &&
          annotation.width >= 0.5 &&
          annotation.width <= 64)
      const articleStroke = annotation.coordinateSpace === 'article'
      const pointsValid =
        Array.isArray(annotation.points) &&
        annotation.points.length >= 2 &&
        annotation.points.every(
          (point) => {
            if (
              !isRecord(point) ||
              typeof point.x !== 'number' ||
              !Number.isFinite(point.x) ||
              typeof point.y !== 'number' ||
              !Number.isFinite(point.y)
            ) {
              return false
            }
            if (articleStroke) {
              return (
                point.x >= -8 &&
                point.x <= 9 &&
                point.y >= -8 &&
                point.y <= 9 &&
                Number.isInteger(point.anchorIndex) &&
                Number(point.anchorIndex) >= 0
              )
            }
            return point.x >= 0 && point.x <= 1 && point.y >= 0 && point.y <= 1
          }
        )
      if (
        !coordinateSpaceValid ||
        !widthValid ||
        !pointsValid ||
        !['pen', 'marker', 'circle'].includes(String(annotation.tool))
      ) {
        return { ok: false, error: '备份中的圈画笔迹格式不正确，已停止恢复。' }
      }
    } else if (annotation.type === 'sticky') {
      const coordinatesValid =
        typeof annotation.x === 'number' &&
        Number.isFinite(annotation.x) &&
        annotation.x >= 0 &&
        annotation.x <= 1 &&
        typeof annotation.y === 'number' &&
        Number.isFinite(annotation.y) &&
        annotation.y >= 0 &&
        annotation.y <= 1
      if (
        !coordinatesValid ||
        typeof annotation.text !== 'string' ||
        !annotation.text.trim() ||
        annotation.text.length > 4000
      ) {
        return { ok: false, error: '备份中的圈画标注格式不正确，已停止恢复。' }
      }
    } else {
      return { ok: false, error: '备份中的圈画标注格式不正确，已停止恢复。' }
    }
  }

  return {
    ok: true,
    backup: {
      schemaVersion: BACKUP_SCHEMA_VERSION,
      app: 'english-reader',
      exportedAt: raw.exportedAt,
      data: {
        articles: raw.data.articles as BackupPayload['data']['articles'],
        progress: raw.data.progress as BackupPayload['data']['progress'],
        favorites: raw.data.favorites as BackupPayload['data']['favorites'],
        vocabulary: raw.data.vocabulary as BackupPayload['data']['vocabulary'],
        lookups: raw.data.lookups as BackupPayload['data']['lookups'],
        notes: raw.data.notes as BackupPayload['data']['notes'],
        translations: raw.data.translations as BackupPayload['data']['translations'],
        annotations: rawAnnotations as AnnotationRecord[]
      }
    }
  }
}
