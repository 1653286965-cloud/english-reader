export type Topic =
  | 'world'
  | 'business'
  | 'technology'
  | 'science'
  | 'culture'
  | 'environment'
  | 'health'
  | 'education'

export type ArticleKind = 'full' | 'brief'
export type ArticleLength = 'short' | 'medium' | 'long'
export type SourceType =
  | 'official'
  | 'news'
  | 'analysis'
  | 'aggregator'
  | 'learning'
  | 'personal'
export type SourceRegion =
  | 'global'
  | 'europe'
  | 'north-america'
  | 'middle-east'
  | 'asia-pacific'
  | 'africa'
  | 'south-america'

export interface ArticleSource {
  id: string
  name: string
  homepage: string
  rights: string
  sourceType?: SourceType
  region?: SourceRegion
}

export interface Article {
  id: string
  title: string
  deck?: string
  source: ArticleSource
  section: string
  topic: Topic
  publishedAt: string
  ingestedAt: string
  kind: ArticleKind
  url: string
  author?: string
  imageUrl?: string
  wordCount: number
  readingMinutes: number
  paragraphs: string[]
  summary?: string
  tags: string[]
  license: string
  featured?: boolean
  imported?: boolean
  contentHash: string
}

export interface LibraryFile {
  schemaVersion: 1
  generatedAt: string
  articles: Article[]
}

export type DisplayMode = 'original' | 'bilingual' | 'translation'

export interface ReaderSettings {
  workerUrl: string
  accessPasscode: string
  voiceURI: string
  speechRate: number
  displayMode: DisplayMode
}

export interface ReadingProgress {
  articleId: string
  progress: number
  paragraphIndex: number
  sentenceIndex: number
  updatedAt: string
  completed: boolean
}

export interface FavoriteRecord {
  articleId: string
  createdAt: string
}

export interface VocabularyEntry {
  id: string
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
  createdAt: string
  lastSeenAt: string
  lookupCount: number
  mastered: boolean
}

export interface LookupRecord {
  id: string
  word: string
  articleId: string
  sentence: string
  definitionZh: string
  source: 'local' | 'contextual'
  lookedUpAt: string
}

export interface NoteAnchor {
  paragraphIndex: number
  sentenceIndex?: number
  word?: string
  quote: string
}

export interface NoteRecord {
  id: string
  articleId: string
  anchor: NoteAnchor
  text: string
  createdAt: string
  updatedAt: string
}

export interface TranslationRecord {
  articleId: string
  paragraphIndex: number
  sourceHash: string
  textZh: string
  model: string
  /** Translation prompt/style revision; absent on legacy cached translations. */
  styleVersion?: string
  createdAt: string
}

export type GrammarLayer = 'core' | 'modifier' | 'logic'

export interface GrammarAnalysis {
  gistZh: string
  skeleton: Array<{ label: string; text: string }>
  segments: Array<{ text: string; role: GrammarLayer; function: string }>
  notes: Array<{ title: string; quote: string; explanationZh: string }>
  ambiguities: string[]
}

export interface GrammarCacheRecord {
  cacheKey: string
  articleId: string
  sentence: string
  contextHash: string
  styleVersion: string
  analysis: GrammarAnalysis
  model: string
  createdAt: string
}

export type AnnotationColor = 'coral' | 'blue' | 'green' | 'amber'
export type AnnotationTool = 'pen' | 'marker' | 'circle'

export interface AnnotationPoint {
  x: number
  y: number
  /**
   * Article-wide strokes are anchored to the paragraph text under each
   * sampled point, so the ink follows reflow, sidebar changes and translated
   * content being added between paragraphs.
   */
  anchorIndex?: number
}

export interface StrokeAnnotation {
  id: string
  articleId: string
  paragraphIndex: number
  type: 'stroke'
  tool: AnnotationTool
  color: AnnotationColor
  /**
   * Omitted on older paragraph-local strokes. New strokes use one continuous
   * article coordinate space and may cross paragraph and margin boundaries.
   */
  coordinateSpace?: 'article'
  /** Rendered stroke width in CSS pixels; omitted on strokes saved before sizing. */
  width?: number
  points: AnnotationPoint[]
  createdAt: string
  updatedAt: string
}

export interface StickyAnnotation {
  id: string
  articleId: string
  paragraphIndex: number
  type: 'sticky'
  x: number
  y: number
  color: AnnotationColor
  text: string
  createdAt: string
  updatedAt: string
}

export type AnnotationRecord = StrokeAnnotation | StickyAnnotation

export interface DictionaryEntry {
  word: string
  phonetic?: string
  translation: string
  definition?: string
  exchange?: string
  tags?: string
}

export interface ContextualExplanation {
  word: string
  contextualMeaning: string
  partOfSpeech: string
  collocation?: string
  explanation?: string
  example?: string
}

export interface BackupPayload {
  schemaVersion: 3
  app: 'english-reader'
  exportedAt: string
  data: {
    articles: Article[]
    progress: ReadingProgress[]
    favorites: FavoriteRecord[]
    vocabulary: VocabularyEntry[]
    lookups: LookupRecord[]
    notes: NoteRecord[]
    translations: TranslationRecord[]
    annotations: AnnotationRecord[]
    grammarAnalyses: GrammarCacheRecord[]
  }
}

export interface AppPreferences {
  voiceURI: string
  speechRate: number
  displayMode: DisplayMode
}
