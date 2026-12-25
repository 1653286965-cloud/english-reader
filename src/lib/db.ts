import { deleteDB, openDB, type DBSchema, type IDBPDatabase } from 'idb'
import type {
  AnnotationRecord,
  Article,
  BackupPayload,
  FavoriteRecord,
  GrammarCacheRecord,
  NoteRecord,
  ReaderSettings,
  ReadingProgress,
  TranslationRecord,
  VocabularyEntry
} from '../types'
import { createEmptyBackup, validateBackup } from './backup'
import { normalizeWord } from './text'

const DATABASE_NAME = 'english-reader'
const DATABASE_VERSION = 3

interface StoredSetting {
  key: string
  value: ReaderSettings
}

interface EnglishReaderDB extends DBSchema {
  articles: {
    key: string
    value: Article
  }
  progress: {
    key: string
    value: ReadingProgress
  }
  favorites: {
    key: string
    value: FavoriteRecord
  }
  vocabulary: {
    key: string
    value: VocabularyEntry
  }
  lookups: {
    key: string
    value: BackupPayload['data']['lookups'][number]
  }
  notes: {
    key: string
    value: NoteRecord
    indexes: { 'by-article': string }
  }
  translations: {
    key: [string, number]
    value: TranslationRecord
    indexes: { 'by-article': string }
  }
  annotations: {
    key: string
    value: AnnotationRecord
    indexes: { 'by-article': string }
  }
  grammarAnalyses: {
    key: string
    value: GrammarCacheRecord
    indexes: { 'by-article': string }
  }
  settings: {
    key: string
    value: StoredSetting
  }
}

let databasePromise: Promise<IDBPDatabase<EnglishReaderDB>> | null = null

const DEFAULT_SETTINGS: ReaderSettings = {
  workerUrl: import.meta.env.VITE_WORKER_URL ?? '',
  accessPasscode: '',
  voiceURI: '',
  speechRate: 0.9,
  displayMode: 'bilingual'
}

export function getDatabase(): Promise<IDBPDatabase<EnglishReaderDB>> {
  if (!databasePromise) {
    databasePromise = openDB<EnglishReaderDB>(DATABASE_NAME, DATABASE_VERSION, {
      upgrade(database, oldVersion) {
        if (oldVersion < 1) {
          database.createObjectStore('articles', { keyPath: 'id' })
          database.createObjectStore('progress', { keyPath: 'articleId' })
          database.createObjectStore('favorites', { keyPath: 'articleId' })
          database.createObjectStore('vocabulary', { keyPath: 'id' })
          database.createObjectStore('lookups', { keyPath: 'id' })

          const notes = database.createObjectStore('notes', { keyPath: 'id' })
          notes.createIndex('by-article', 'articleId')

          const translations = database.createObjectStore('translations', {
            keyPath: ['articleId', 'paragraphIndex']
          })
          translations.createIndex('by-article', 'articleId')

          database.createObjectStore('settings', { keyPath: 'key' })
        }
        if (oldVersion < 2) {
          const annotations = database.createObjectStore('annotations', {
            keyPath: 'id'
          })
          annotations.createIndex('by-article', 'articleId')
        }
        if (oldVersion < 3) {
          const grammarAnalyses = database.createObjectStore(
            'grammarAnalyses',
            { keyPath: 'cacheKey' }
          )
          grammarAnalyses.createIndex('by-article', 'articleId')
        }
      }
    })
  }
  return databasePromise
}

export async function resetDatabase(): Promise<void> {
  if (databasePromise) {
    const database = await databasePromise
    database.close()
    databasePromise = null
  }
  await deleteDB(DATABASE_NAME)
}

export async function saveImportedArticle(article: Article): Promise<void> {
  const database = await getDatabase()
  await database.put('articles', { ...article, imported: true })
}

export async function listImportedArticles(): Promise<Article[]> {
  const database = await getDatabase()
  const articles = await database.getAll('articles')
  return articles.sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))
}

export async function deleteImportedArticle(articleId: string): Promise<void> {
  const database = await getDatabase()
  const transaction = database.transaction(
    [
      'articles',
      'progress',
      'favorites',
      'notes',
      'translations',
      'annotations',
      'grammarAnalyses'
    ],
    'readwrite'
  )
  await Promise.all([
    transaction.objectStore('articles').delete(articleId),
    transaction.objectStore('progress').delete(articleId),
    transaction.objectStore('favorites').delete(articleId),
    transaction.objectStore('notes').delete(articleId),
    transaction.objectStore('annotations').index('by-article').openCursor(articleId).then(async (cursor) => {
      while (cursor) {
        await cursor.delete()
        cursor = await cursor.continue()
      }
    }),
    transaction.objectStore('grammarAnalyses').index('by-article').openCursor(articleId).then(async (cursor) => {
      while (cursor) {
        await cursor.delete()
        cursor = await cursor.continue()
      }
    }),
    transaction.objectStore('translations').index('by-article').openCursor(articleId).then(async (cursor) => {
      while (cursor) {
        await cursor.delete()
        cursor = await cursor.continue()
      }
    }),
    transaction.done
  ])
}

export async function saveFavorite(articleId: string, favorite: boolean): Promise<void> {
  const database = await getDatabase()
  if (favorite) {
    await database.put('favorites', {
      articleId,
      createdAt: new Date().toISOString()
    })
  } else {
    await database.delete('favorites', articleId)
  }
}

export async function listFavorites(): Promise<FavoriteRecord[]> {
  const database = await getDatabase()
  const favorites = await database.getAll('favorites')
  return favorites.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}

export async function saveProgress(progress: ReadingProgress): Promise<void> {
  const database = await getDatabase()
  await database.put('progress', progress)
}

export async function getProgress(articleId: string): Promise<ReadingProgress | undefined> {
  const database = await getDatabase()
  return database.get('progress', articleId)
}

export async function listProgress(): Promise<ReadingProgress[]> {
  const database = await getDatabase()
  const entries = await database.getAll('progress')
  return entries.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
}

export async function saveTranslation(record: TranslationRecord): Promise<void> {
  const database = await getDatabase()
  await database.put('translations', record)
}

export async function listTranslationRecords(
  articleId: string
): Promise<TranslationRecord[]> {
  const database = await getDatabase()
  const records = await database.getAllFromIndex('translations', 'by-article', articleId)
  return records.sort((left, right) => left.paragraphIndex - right.paragraphIndex)
}

export async function getTranslations(articleId: string): Promise<Record<number, string>> {
  const records = await listTranslationRecords(articleId)
  return Object.fromEntries(records.map((record) => [record.paragraphIndex, record.textZh]))
}

export interface VocabularyLookupInput {
  word: string
  displayWord: string
  phonetic?: string
  partOfSpeech?: string
  definitionZh: string
  contextualMeaning?: string
  collocation?: string
  example?: string
  articleId: string
  articleTitle: string
  sentence: string
}

export async function recordVocabularyLookup(
  input: VocabularyLookupInput
): Promise<VocabularyEntry> {
  const database = await getDatabase()
  const word = normalizeWord(input.word)
  const existing = await database.get('vocabulary', word)
  const now = new Date().toISOString()
  const entry: VocabularyEntry = {
    id: word,
    word,
    displayWord: input.displayWord || existing?.displayWord || input.word,
    phonetic: input.phonetic ?? existing?.phonetic,
    partOfSpeech: input.partOfSpeech ?? existing?.partOfSpeech,
    definitionZh: input.definitionZh || existing?.definitionZh || '暂无本地释义',
    contextualMeaning: input.contextualMeaning ?? existing?.contextualMeaning,
    collocation: input.collocation ?? existing?.collocation,
    example: input.example ?? existing?.example,
    articleId: input.articleId,
    articleTitle: input.articleTitle,
    sentence: input.sentence,
    createdAt: existing?.createdAt ?? now,
    lastSeenAt: now,
    lookupCount: (existing?.lookupCount ?? 0) + 1,
    mastered: existing?.mastered ?? false
  }
  await database.put('vocabulary', entry)
  return entry
}

export async function listVocabulary(): Promise<VocabularyEntry[]> {
  const database = await getDatabase()
  const entries = await database.getAll('vocabulary')
  return entries.sort((a, b) => b.lastSeenAt.localeCompare(a.lastSeenAt))
}

export async function updateVocabulary(
  id: string,
  patch: Partial<Pick<VocabularyEntry, 'mastered' | 'contextualMeaning' | 'collocation' | 'example'>>
): Promise<VocabularyEntry | undefined> {
  const database = await getDatabase()
  const existing = await database.get('vocabulary', id)
  if (!existing) return undefined
  const updated = { ...existing, ...patch }
  await database.put('vocabulary', updated)
  return updated
}

export async function removeVocabulary(id: string): Promise<void> {
  const database = await getDatabase()
  await database.delete('vocabulary', id)
}

export async function saveNote(note: NoteRecord): Promise<void> {
  const database = await getDatabase()
  await database.put('notes', note)
}

export async function listNotes(articleId?: string): Promise<NoteRecord[]> {
  const database = await getDatabase()
  const notes = articleId
    ? await database.getAllFromIndex('notes', 'by-article', articleId)
    : await database.getAll('notes')
  return notes.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
}

export async function deleteNote(id: string): Promise<void> {
  const database = await getDatabase()
  await database.delete('notes', id)
}

export async function saveAnnotation(annotation: AnnotationRecord): Promise<void> {
  const database = await getDatabase()
  await database.put('annotations', annotation)
}

export async function listAnnotations(
  articleId?: string
): Promise<AnnotationRecord[]> {
  const database = await getDatabase()
  const annotations = articleId
    ? await database.getAllFromIndex('annotations', 'by-article', articleId)
    : await database.getAll('annotations')
  return annotations.sort((a, b) => a.createdAt.localeCompare(b.createdAt))
}

export async function deleteAnnotation(id: string): Promise<void> {
  const database = await getDatabase()
  await database.delete('annotations', id)
}

export async function saveGrammarAnalysis(
  record: GrammarCacheRecord
): Promise<void> {
  const database = await getDatabase()
  await database.put('grammarAnalyses', record)
}

export async function getGrammarAnalysis(
  cacheKey: string
): Promise<GrammarCacheRecord | undefined> {
  const database = await getDatabase()
  return database.get('grammarAnalyses', cacheKey)
}

export async function getReaderSettings(): Promise<ReaderSettings> {
  const database = await getDatabase()
  const stored = await database.get('settings', 'reader')
  return { ...DEFAULT_SETTINGS, ...stored?.value }
}

export async function saveReaderSettings(settings: ReaderSettings): Promise<void> {
  const database = await getDatabase()
  await database.put('settings', { key: 'reader', value: settings })
}

export async function exportLocalBackup(
  exportedAt = new Date().toISOString()
): Promise<BackupPayload> {
  const database = await getDatabase()
  const [articles, progress, favorites, vocabulary, lookups, notes, translations, annotations, grammarAnalyses] =
    await Promise.all([
      database.getAll('articles'),
      database.getAll('progress'),
      database.getAll('favorites'),
      database.getAll('vocabulary'),
      database.getAll('lookups'),
      database.getAll('notes'),
      database.getAll('translations'),
      database.getAll('annotations'),
      database.getAll('grammarAnalyses')
    ])

  return {
    ...createEmptyBackup(exportedAt),
    data: {
      articles,
      progress,
      favorites,
      vocabulary,
      lookups,
      notes,
      translations,
      annotations,
      grammarAnalyses
    }
  }
}

export async function importLocalBackup(raw: unknown): Promise<BackupPayload> {
  const validation = validateBackup(raw)
  if (!validation.ok) throw new Error(validation.error)

  const database = await getDatabase()
  const { data } = validation.backup
  const dataStores = [
    'articles',
    'progress',
    'favorites',
    'vocabulary',
    'lookups',
    'notes',
    'translations',
    'annotations',
    'grammarAnalyses'
  ] as const
  const transaction = database.transaction(dataStores, 'readwrite')

  for (const storeName of dataStores) {
    await transaction.objectStore(storeName).clear()
  }
  for (const article of data.articles) await transaction.objectStore('articles').put(article)
  for (const item of data.progress) await transaction.objectStore('progress').put(item)
  for (const item of data.favorites) await transaction.objectStore('favorites').put(item)
  for (const item of data.vocabulary) await transaction.objectStore('vocabulary').put(item)
  for (const item of data.lookups) await transaction.objectStore('lookups').put(item)
  for (const item of data.notes) await transaction.objectStore('notes').put(item)
  for (const item of data.translations) {
    await transaction.objectStore('translations').put(item)
  }
  for (const item of data.annotations) {
    await transaction.objectStore('annotations').put(item)
  }
  for (const item of data.grammarAnalyses) {
    await transaction.objectStore('grammarAnalyses').put(item)
  }
  await transaction.done

  return validation.backup
}

export function createDefaultReaderSettings(): ReaderSettings {
  return { ...DEFAULT_SETTINGS }
}
