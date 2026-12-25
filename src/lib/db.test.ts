import { beforeEach, describe, expect, it } from 'vitest'
import type { Article, NoteRecord, ReaderSettings, VocabularyEntry } from '../types'
import {
  exportLocalBackup,
  getGrammarAnalysis,
  getProgress,
  getReaderSettings,
  getTranslations,
  importLocalBackup,
  listFavorites,
  listImportedArticles,
  listAnnotations,
  listNotes,
  listTranslationRecords,
  listVocabulary,
  recordVocabularyLookup,
  resetDatabase,
  saveFavorite,
  saveGrammarAnalysis,
  saveAnnotation,
  saveImportedArticle,
  saveNote,
  saveProgress,
  saveReaderSettings,
  saveTranslation,
  deleteAnnotation,
  updateVocabulary
} from './db'

const article: Article = {
  id: 'test-article',
  title: 'A Test Article',
  source: {
    id: 'test',
    name: 'Test Press',
    homepage: 'https://example.com',
    rights: 'Test content'
  },
  section: 'Science',
  topic: 'science',
  publishedAt: '2026-12-22T00:00:00.000Z',
  ingestedAt: '2026-12-22T01:00:00.000Z',
  kind: 'full',
  url: 'https://example.com/story',
  wordCount: 8,
  readingMinutes: 1,
  paragraphs: ['A short test article for local storage.'],
  tags: ['test'],
  license: 'Test content',
  contentHash: 'hash-test'
}

const lookupInput = {
  word: 'resilient',
  displayWord: 'resilient',
  phonetic: '/rɪˈzɪliənt/',
  partOfSpeech: 'adj.',
  definitionZh: '有韧性的；能恢复的',
  articleId: article.id,
  articleTitle: article.title,
  sentence: 'A resilient system recovers quickly.'
}

beforeEach(async () => {
  await resetDatabase()
})

describe('local IndexedDB storage', () => {
  it('stores imported articles, reading progress, favorites and translation cache', async () => {
    await saveImportedArticle({ ...article, imported: true })
    await saveFavorite(article.id, true)
    await saveProgress({
      articleId: article.id,
      progress: 0.5,
      paragraphIndex: 2,
      sentenceIndex: 1,
      updatedAt: '2026-12-22T02:00:00.000Z',
      completed: false
    })
    await saveTranslation({
      articleId: article.id,
      paragraphIndex: 0,
      sourceHash: 'hash-one',
      textZh: '一则用于本地存储的短篇测试文章。',
      model: 'deepseek-flash',
      styleVersion: 'natural-zh-v2',
      createdAt: '2026-12-22T03:00:00.000Z'
    })

    expect((await listImportedArticles()).map((item) => item.id)).toEqual([article.id])
    expect((await listFavorites()).map((item) => item.articleId)).toEqual([article.id])
    expect(await getProgress(article.id)).toMatchObject({
      paragraphIndex: 2,
      sentenceIndex: 1
    })
    expect(await getTranslations(article.id)).toEqual({
      0: '一则用于本地存储的短篇测试文章。'
    })
    expect(await listTranslationRecords(article.id)).toMatchObject([
      {
        paragraphIndex: 0,
        styleVersion: 'natural-zh-v2'
      }
    ])
  })

  it('stores versioned grammar analyses and includes them in backups', async () => {
    const record = {
      cacheKey: 'grammar:grammar-zh-v1:abc',
      articleId: article.id,
      sentence: 'Russia attacked Ukraine.',
      contextHash: 'abc',
      styleVersion: 'grammar-zh-v1',
      model: 'deepseek-flash',
      createdAt: '2026-12-25T04:00:00.000Z',
      analysis: {
        gistZh: '俄罗斯袭击了乌克兰。',
        skeleton: [{ label: '主干', text: 'Russia attacked Ukraine' }],
        segments: [
          {
            text: 'Russia attacked Ukraine.',
            role: 'core' as const,
            function: '主谓宾'
          }
        ],
        notes: [],
        ambiguities: []
      }
    }
    await saveGrammarAnalysis(record)
    expect(await getGrammarAnalysis(record.cacheKey)).toEqual(record)
    const backup = await exportLocalBackup('2026-12-25T04:01:00.000Z')
    expect(backup.schemaVersion).toBe(3)
    expect(backup.data.grammarAnalyses).toEqual([record])
  })

  it('collects a word once and increments its lookup count without duplicating the entry', async () => {
    const first = await recordVocabularyLookup(lookupInput)
    const second = await recordVocabularyLookup({
      ...lookupInput,
      contextualMeaning: '此处指系统受冲击后恢复活力的能力'
    })

    expect(second.id).toBe(first.id)
    expect(second.lookupCount).toBe(2)
    expect(second.contextualMeaning).toContain('恢复活力')
    expect(await listVocabulary()).toHaveLength(1)

    await updateVocabulary(second.id, { mastered: true })
    expect((await listVocabulary())[0].mastered).toBe(true)
  })

  it('saves, edits and removes anchored notes', async () => {
    const note: NoteRecord = {
      id: 'note-1',
      articleId: article.id,
      anchor: {
        paragraphIndex: 0,
        sentenceIndex: 0,
        word: 'resilient',
        quote: 'A resilient system recovers quickly.'
      },
      text: 'resilient 强调恢复能力，不只表示“坚强”。',
      createdAt: '2026-12-22T03:00:00.000Z',
      updatedAt: '2026-12-22T03:00:00.000Z'
    }

    await saveNote(note)
    await saveNote({ ...note, text: '修改后的笔记' })
    expect(await listNotes(article.id)).toMatchObject([
      { id: 'note-1', text: '修改后的笔记' }
    ])
  })

  it('exports learning data without private relay credentials', async () => {
    const settings: ReaderSettings = {
      workerUrl: 'https://relay.example.workers.dev',
      accessPasscode: 'super-private-passcode',
      voiceURI: 'Samantha',
      speechRate: 0.9,
      displayMode: 'bilingual'
    }
    await saveReaderSettings(settings)
    await recordVocabularyLookup(lookupInput)
    await saveAnnotation({
      id: 'stroke-export',
      articleId: article.id,
      paragraphIndex: 0,
      type: 'stroke',
      tool: 'pen',
      color: 'coral',
      points: [
        { x: 0.1, y: 0.2 },
        { x: 0.4, y: 0.3 }
      ],
      createdAt: '2026-12-22T03:30:00.000Z',
      updatedAt: '2026-12-22T03:30:00.000Z'
    })

    const backup = await exportLocalBackup('2026-12-22T04:00:00.000Z')
    const serialized = JSON.stringify(backup)

    expect(backup.data.vocabulary).toHaveLength(1)
    expect(backup.data.annotations).toHaveLength(1)
    expect(serialized).not.toContain('super-private-passcode')
    expect(serialized).not.toContain('relay.example')
  })

  it('replaces learning data during restore while retaining device relay settings', async () => {
    await saveReaderSettings({
      workerUrl: 'https://relay.example.workers.dev',
      accessPasscode: 'device-only-code',
      voiceURI: '',
      speechRate: 0.9,
      displayMode: 'original'
    })
    await saveNote({
      id: 'old-note',
      articleId: article.id,
      anchor: { paragraphIndex: 0, quote: 'Old quote' },
      text: '旧笔记',
      createdAt: '2026-12-22T03:00:00.000Z',
      updatedAt: '2026-12-22T03:00:00.000Z'
    })

    const backup = await exportLocalBackup('2026-12-22T04:00:00.000Z')
    backup.data.notes = [
      {
        id: 'restored-note',
        articleId: article.id,
        anchor: { paragraphIndex: 1, quote: 'Restored quote' },
        text: '恢复的笔记',
        createdAt: '2026-12-21T03:00:00.000Z',
        updatedAt: '2026-12-21T03:00:00.000Z'
      }
    ]

    await importLocalBackup(backup)

    expect((await listNotes()).map((note) => note.id)).toEqual(['restored-note'])
    expect((await getReaderSettings()).accessPasscode).toBe('device-only-code')
  })

  it('stores freehand strokes and sticky annotations by paragraph and removes them', async () => {
    await saveAnnotation({
      id: 'stroke-1',
      articleId: article.id,
      paragraphIndex: 1,
      type: 'stroke',
      tool: 'marker',
      color: 'amber',
      points: [
        { x: 0.1, y: 0.2 },
        { x: 0.5, y: 0.25 },
        { x: 0.8, y: 0.3 }
      ],
      createdAt: '2026-12-22T03:30:00.000Z',
      updatedAt: '2026-12-22T03:30:00.000Z'
    })
    await saveAnnotation({
      id: 'sticky-1',
      articleId: article.id,
      paragraphIndex: 1,
      type: 'sticky',
      x: 0.7,
      y: 0.4,
      color: 'blue',
      text: '这里是在下定义，注意与举例区分。',
      createdAt: '2026-12-22T03:40:00.000Z',
      updatedAt: '2026-12-22T03:40:00.000Z'
    })

    const saved = await listAnnotations(article.id)
    expect(saved).toHaveLength(2)
    expect(saved.find((item) => item.type === 'stroke')).toMatchObject({
      paragraphIndex: 1,
      tool: 'marker',
      points: expect.arrayContaining([{ x: 0.8, y: 0.3 }])
    })
    expect(saved.find((item) => item.type === 'sticky')).toMatchObject({
      text: '这里是在下定义，注意与举例区分。'
    })

    await deleteAnnotation('stroke-1')
    expect((await listAnnotations(article.id)).map((item) => item.id)).toEqual(['sticky-1'])
  })
})
