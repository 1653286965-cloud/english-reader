import {
  ArrowLeft,
  Bookmark,
  BookOpen,
  Bot,
  Check,
  CheckCircle2,
  ChevronRight,
  Circle,
  Clock3,
  ExternalLink,
  FileText,
  Headphones,
  Highlighter,
  Languages,
  LoaderCircle,
  Eraser,
  NotebookPen,
  PenLine,
  Pencil,
  Play,
  RefreshCw,
  Redo2,
  Sparkles,
  StickyNote,
  Trash2,
  Undo2,
  Volume2
} from 'lucide-react'
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState
} from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  AnnotationComposer,
  type AnnotationComposerTarget
} from '../components/AnnotationComposer'
import { ArticleAnnotationLayer } from '../components/ArticleAnnotationLayer'
import { GrammarPanel } from '../components/GrammarPanel'
import { NotesDrawer } from '../components/NotesDrawer'
import { SpeechPlayer } from '../components/SpeechPlayer'
import {
  WordLookupPanel,
  type WordSelection
} from '../components/WordLookupPanel'
import { ErrorState, LoadingState } from '../components/States'
import { useApp } from '../context/AppContext'
import { useSpeech } from '../hooks/useSpeech'
import { useAnnotationGestures } from '../hooks/useAnnotationGestures'
import {
  deleteAnnotation,
  getGrammarAnalysis,
  listAnnotations,
  listTranslationRecords,
  saveAnnotation,
  saveGrammarAnalysis,
  saveProgress
} from '../lib/db'
import {
  ANNOTATION_WIDTH_STEP,
  ANNOTATION_COLORS,
  getToolStrokeWidth,
  MAX_ANNOTATION_WIDTH,
  MIN_ANNOTATION_WIDTH,
  normalizeAnnotationWidth,
  type AnnotationDrawingTool
} from '../lib/annotations'
import {
  loadDictionaryIndex,
  type DictionaryIndex
} from '../lib/dictionary'
import {
  createGrammarCacheKey,
  createGrammarContextHash,
  GRAMMAR_STYLE_VERSION,
  grammarRequestFromArticle,
  requestGrammarAnalysis
} from '../lib/grammar'
import {
  getArticleLength,
  getLengthLabel
} from '../lib/library'
import {
  formatDate,
  TOPIC_META
} from '../lib/presentation'
import {
  getSourceRegion,
  getSourceType,
  SOURCE_REGION_META,
  SOURCE_TYPE_META
} from '../lib/sources'
import {
  buildSpeechQueue
} from '../lib/speech'
import { splitSentences, tokenizeText } from '../lib/text'
import {
  hasOutdatedTranslationStyle,
  translateMissingParagraphs
} from '../lib/translation'
import type {
  AnnotationColor,
  AnnotationPoint,
  AnnotationRecord,
  AnnotationTool,
  Article,
  DisplayMode,
  GrammarAnalysis,
  NoteAnchor,
  StickyAnnotation,
  StrokeAnnotation
} from '../types'

interface ReaderParagraphProps {
  article: Article
  paragraph: string
  paragraphIndex: number
  startGlobalIndex: number
  mode: DisplayMode
  translation?: string
  activeGlobalIndex: number
  selectedOccurrence: string | null
  grammarMode: boolean
  activeGrammarIndex: number | null
  vocabularyWords: Set<string>
  onWordClick: (selection: WordSelection) => void
  onGrammarSentence: (
    globalSentenceIndex: number,
    sentence: string,
    paragraphIndex: number,
    sentenceIndex: number
  ) => void
  onPlayFrom: (globalIndex: number) => void
}

interface GrammarSelection {
  globalSentenceIndex: number
  paragraphIndex: number
  sentenceIndex: number
  sentence: string
  previous: string
  next: string
}

type AnnotationHistoryEntry =
  | { action: 'create'; record: AnnotationRecord }
  | { action: 'delete'; record: AnnotationRecord }

const ANNOTATION_WIDTH_STORAGE_KEY = 'english-reader:annotation-brush-width'

function loadAnnotationBrushWidth(): number {
  try {
    return normalizeAnnotationWidth(
      window.localStorage.getItem(ANNOTATION_WIDTH_STORAGE_KEY)
    )
  } catch {
    return normalizeAnnotationWidth(null)
  }
}

function ReaderParagraph({
  paragraph,
  paragraphIndex,
  startGlobalIndex,
  mode,
  translation,
  activeGlobalIndex,
  selectedOccurrence,
  grammarMode,
  activeGrammarIndex,
  vocabularyWords,
  onWordClick,
  onGrammarSentence,
  onPlayFrom
}: ReaderParagraphProps) {
  const sentences = useMemo(() => splitSentences(paragraph), [paragraph])
  const showOriginal = mode !== 'translation'
  const showTranslation = mode !== 'original'

  return (
    <section
      className="reader-paragraph"
      data-paragraph-index={paragraphIndex}
      aria-label={`第 ${paragraphIndex + 1} 段`}
    >
      {showOriginal && (
        <div className="reader-paragraph__original">
          <button
            type="button"
            className="paragraph-play"
            onClick={() => onPlayFrom(startGlobalIndex)}
            aria-label={`从第 ${paragraphIndex + 1} 段开始朗读`}
            title="从这里开始朗读"
          >
            <Play size={14} fill="currentColor" />
          </button>
          <div className="reader-paragraph__text">
            <p>
              {sentences.map((sentence, sentenceIndex) => {
              const globalIndex = startGlobalIndex + sentenceIndex
              const tokens = tokenizeText(sentence)
              return (
                <span
                  key={`${globalIndex}-${sentence.slice(0, 16)}`}
                  className={`reader-sentence ${activeGlobalIndex === globalIndex ? 'is-speaking' : ''} ${grammarMode ? 'is-grammar-target' : ''} ${grammarMode && activeGrammarIndex === globalIndex ? 'is-grammar-active' : ''}`}
                  data-global-sentence={globalIndex}
                  role={grammarMode ? 'button' : undefined}
                  tabIndex={grammarMode ? 0 : undefined}
                  aria-label={
                    grammarMode
                      ? `解析第 ${paragraphIndex + 1} 段第 ${sentenceIndex + 1} 句`
                      : undefined
                  }
                  onClick={
                    grammarMode
                      ? () =>
                          onGrammarSentence(
                            globalIndex,
                            sentence,
                            paragraphIndex,
                            sentenceIndex
                          )
                      : undefined
                  }
                  onKeyDown={
                    grammarMode
                      ? (event) => {
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault()
                            onGrammarSentence(
                              globalIndex,
                              sentence,
                              paragraphIndex,
                              sentenceIndex
                            )
                          }
                        }
                      : undefined
                  }
                >
                  {tokens.map((token, tokenIndex) => {
                    if (token.kind === 'text') {
                      return <span key={`t-${tokenIndex}`}>{token.value}</span>
                    }
                    const occurrenceKey = `${paragraphIndex}:${sentenceIndex}:${token.start}`
                    return (
                      <span
                        key={`w-${tokenIndex}`}
                        className={`word-token ${selectedOccurrence === occurrenceKey ? 'is-selected' : ''} ${vocabularyWords.has(token.normalized) ? 'is-vocabulary' : ''} ${grammarMode ? 'is-grammar-mode' : ''}`}
                        role={grammarMode ? undefined : 'button'}
                        tabIndex={grammarMode ? -1 : 0}
                        onClick={(event) => {
                          event.stopPropagation()
                          if (grammarMode) {
                            onGrammarSentence(
                              globalIndex,
                              sentence,
                              paragraphIndex,
                              sentenceIndex
                            )
                            return
                          }
                          onWordClick({
                            token,
                            paragraphIndex,
                            sentenceIndex,
                            globalSentenceIndex: globalIndex,
                            sentence,
                            occurrenceKey
                          })
                        }}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault()
                            if (grammarMode) {
                              onGrammarSentence(
                                globalIndex,
                                sentence,
                                paragraphIndex,
                                sentenceIndex
                              )
                              return
                            }
                            onWordClick({
                              token,
                              paragraphIndex,
                              sentenceIndex,
                              globalSentenceIndex: globalIndex,
                              sentence,
                              occurrenceKey
                            })
                          }
                        }}
                      >
                        {token.value}
                      </span>
                    )
                  })}
                  {sentenceIndex < sentences.length - 1 ? ' ' : ''}
                </span>
              )
              })}
            </p>
          </div>
        </div>
      )}

      {showTranslation && (
        <div className={`reader-translation ${translation ? '' : 'is-pending'}`}>
          <div className="reader-translation__label">
            <Sparkles size={13} /> DeepSeek 参考译文
          </div>
          {translation ? (
            <p>{translation}</p>
          ) : (
            <p className="translation-placeholder">这一段尚未生成参考译文。</p>
          )}
        </div>
      )}
    </section>
  )
}

export function ReaderPage() {
  const { articleId = '' } = useParams()
  const navigate = useNavigate()
  const {
    articles,
    loading,
    settings,
    updateSettings,
    favoriteIds,
    toggleFavorite,
    progressById,
    vocabulary,
    notes,
    refreshUserData,
    showToast
  } = useApp()
  const article = articles.find((item) => item.id === articleId)

  const [translations, setTranslations] = useState<Record<number, string>>({})
  const [translationBusy, setTranslationBusy] = useState(false)
  const [translationProgress, setTranslationProgress] = useState<{
    done: number
    total: number
  } | null>(null)
  const [translationError, setTranslationError] = useState('')
  const [translationStyleStale, setTranslationStyleStale] = useState(false)
  const [dictionaryIndex, setDictionaryIndex] = useState<DictionaryIndex | null>(null)
  const [dictionaryLoading, setDictionaryLoading] = useState(false)
  const [dictionaryAttempted, setDictionaryAttempted] = useState(false)
  const [selectedWord, setSelectedWord] = useState<WordSelection | null>(null)
  const [notesOpen, setNotesOpen] = useState(false)
  const [notesAnchor, setNotesAnchor] = useState<NoteAnchor | null>(null)
  const [annotations, setAnnotations] = useState<AnnotationRecord[]>([])
  const [annotationMode, setAnnotationMode] = useState(false)
  const [annotationTool, setAnnotationTool] =
    useState<AnnotationDrawingTool>('pen')
  const [annotationColor, setAnnotationColor] =
    useState<AnnotationColor>('coral')
  const [annotationBrushWidth, setAnnotationBrushWidth] =
    useState(loadAnnotationBrushWidth)
  const [annotationComposer, setAnnotationComposer] =
    useState<AnnotationComposerTarget | null>(null)
  const [annotationHistoryCount, setAnnotationHistoryCount] = useState(0)
  const [annotationRedoCount, setAnnotationRedoCount] = useState(0)
  const annotationHistoryRef = useRef<AnnotationHistoryEntry[]>([])
  const annotationRedoRef = useRef<AnnotationHistoryEntry[]>([])
  const [grammarMode, setGrammarMode] = useState(false)
  const [grammarSelection, setGrammarSelection] =
    useState<GrammarSelection | null>(null)
  const [grammarAnalysis, setGrammarAnalysis] =
    useState<GrammarAnalysis | null>(null)
  const [grammarLoading, setGrammarLoading] = useState(false)
  const [grammarError, setGrammarError] = useState('')
  const [grammarCached, setGrammarCached] = useState(false)
  const grammarRequestIdRef = useRef(0)
  const grammarLoadingKeyRef = useRef('')
  const [scrollPercent, setScrollPercent] = useState(0)
  const saveTimerRef = useRef<number | null>(null)
  const restoredArticleRef = useRef('')
  const readingMetaRef = useRef({
    articleId: '',
    paragraphs: [] as string[],
    queue: [] as ReturnType<typeof buildSpeechQueue>,
    activeIndex: -1
  })

  useEffect(() => {
    try {
      window.localStorage.setItem(
        ANNOTATION_WIDTH_STORAGE_KEY,
        String(annotationBrushWidth)
      )
    } catch {
      // Private browsing or storage policies may disable localStorage.
    }
  }, [annotationBrushWidth])

  const queue = useMemo(
    () => (article ? buildSpeechQueue(article.paragraphs) : []),
    [article?.id]
  )
  const speech = useSpeech({
    queue,
    rate: settings.speechRate,
    voiceURI: settings.voiceURI,
    onError: showToast
  })
  useAnnotationGestures({
    enabled: annotationMode,
    onUndo: () => {
      void undoLastAnnotation()
    },
    onRedo: () => {
      void redoLastAnnotation()
    }
  })

  const paragraphStarts = useMemo(() => {
    if (!article) return []
    let globalIndex = 0
    return article.paragraphs.map((paragraph) => {
      const start = globalIndex
      globalIndex += splitSentences(paragraph).length
      return start
    })
  }, [article?.id])

  const notesForArticle = useMemo(
    () => notes.filter((note) => note.articleId === articleId),
    [articleId, notes]
  )
  const vocabularyWords = useMemo(
    () => new Set(vocabulary.map((entry) => entry.word)),
    [vocabulary]
  )

  useEffect(() => {
    if (!article) return
    let cancelled = false
    listTranslationRecords(article.id)
      .then((records) => {
        if (cancelled) return
        setTranslations(
          Object.fromEntries(
            records.map((record) => [record.paragraphIndex, record.textZh])
          )
        )
        setTranslationStyleStale(hasOutdatedTranslationStyle(records))
      })
      .catch(() => {
        if (!cancelled) showToast('读取已缓存译文失败')
      })
    listAnnotations(article.id)
      .then((stored) => {
        if (!cancelled) setAnnotations(stored)
      })
      .catch(() => {
        if (!cancelled) showToast('读取圈画标注失败')
      })
    setSelectedWord(null)
    setNotesOpen(false)
    setAnnotationMode(false)
    setAnnotationComposer(null)
    annotationHistoryRef.current = []
    annotationRedoRef.current = []
    setAnnotationHistoryCount(0)
    setAnnotationRedoCount(0)
    grammarRequestIdRef.current += 1
    grammarLoadingKeyRef.current = ''
    setGrammarMode(false)
    setGrammarSelection(null)
    setGrammarAnalysis(null)
    setGrammarLoading(false)
    setGrammarError('')
    setGrammarCached(false)
    setTranslationError('')
    setTranslationStyleStale(false)
    return () => {
      cancelled = true
    }
  }, [article?.id, showToast])

  useEffect(() => {
    if (!article || restoredArticleRef.current === article.id) return
    const saved = progressById[article.id]
    if (!saved || saved.progress < 0.04 || saved.progress >= 0.94) return
    restoredArticleRef.current = article.id
    const timer = window.setTimeout(() => {
      const target = document.querySelector<HTMLElement>(
        `[data-paragraph-index="${saved.paragraphIndex}"]`
      )
      if (!target) return
      const top = target.getBoundingClientRect().top + window.scrollY - 130
      window.scrollTo({ top, behavior: 'smooth' })
    }, 280)
    return () => window.clearTimeout(timer)
  }, [article?.id, progressById])

  useEffect(() => {
    if (speech.activeIndex < 0) return
    const node = document.querySelector<HTMLElement>(
      `[data-global-sentence="${speech.activeIndex}"]`
    )
    node?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [speech.activeIndex])

  useEffect(() => {
    if (!article) return
    readingMetaRef.current = {
      articleId: article.id,
      paragraphs: article.paragraphs,
      queue,
      activeIndex: speech.activeIndex
    }
  }, [article, queue, speech.activeIndex])

  const calculateReadingPosition = useCallback(() => {
    const scrollable = Math.max(
      1,
      document.documentElement.scrollHeight - window.innerHeight
    )
    const progress = Math.min(1, Math.max(0, window.scrollY / scrollable))
    const paragraphNodes = Array.from(
      document.querySelectorAll<HTMLElement>('.reader-paragraph')
    )
    let paragraphIndex = 0
    for (const node of paragraphNodes) {
      if (node.getBoundingClientRect().top <= window.innerHeight * 0.42) {
        paragraphIndex = Number(node.dataset.paragraphIndex ?? 0)
      } else {
        break
      }
    }
    return { progress, paragraphIndex }
  }, [])

  const persistReadingProgress = useCallback(
    async (refreshAfter = false) => {
      const meta = readingMetaRef.current
      if (!meta.articleId) return
      const { progress, paragraphIndex } = calculateReadingPosition()
      const sentenceIndex =
        meta.activeIndex >= 0
          ? meta.queue[meta.activeIndex]?.sentenceIndex ?? 0
          : 0
      await saveProgress({
        articleId: meta.articleId,
        progress: Number(progress.toFixed(4)),
        paragraphIndex,
        sentenceIndex,
        updatedAt: new Date().toISOString(),
        completed: progress >= 0.94
      })
      if (refreshAfter) await refreshUserData()
    },
    [calculateReadingPosition, refreshUserData]
  )

  useEffect(() => {
    if (!article) return
    const onScroll = () => {
      const { progress } = calculateReadingPosition()
      setScrollPercent(progress)
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current)
      saveTimerRef.current = window.setTimeout(() => {
        void persistReadingProgress(false)
      }, 800)
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    onScroll()
    return () => {
      window.removeEventListener('scroll', onScroll)
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current)
      void persistReadingProgress(true)
    }
  }, [article?.id, calculateReadingPosition, persistReadingProgress])

  const ensureDictionary = useCallback(() => {
    if (dictionaryIndex || dictionaryLoading || dictionaryAttempted) return
    setDictionaryLoading(true)
    setDictionaryAttempted(true)
    loadDictionaryIndex()
      .then((index) => setDictionaryIndex(index))
      .catch(() => showToast('离线词典加载失败，可继续使用 AI 语境释义'))
      .finally(() => setDictionaryLoading(false))
  }, [dictionaryAttempted, dictionaryIndex, dictionaryLoading, showToast])

  const changeMode = useCallback(
    (mode: DisplayMode) => {
      void updateSettings({ displayMode: mode })
      if (mode !== 'original') ensureDictionary()
    },
    [ensureDictionary, updateSettings]
  )

  function closeGrammarPanel() {
    grammarRequestIdRef.current += 1
    grammarLoadingKeyRef.current = ''
    setGrammarSelection(null)
    setGrammarAnalysis(null)
    setGrammarLoading(false)
    setGrammarError('')
    setGrammarCached(false)
  }

  function toggleGrammarMode() {
    if (grammarMode) {
      setGrammarMode(false)
      closeGrammarPanel()
      return
    }
    if (settings.displayMode === 'translation') void changeMode('bilingual')
    setGrammarMode(true)
    setSelectedWord(null)
    setAnnotationMode(false)
    setAnnotationComposer(null)
  }

  async function loadGrammarAnalysis(
    selection: GrammarSelection,
    force = false
  ) {
    if (!article) return
    const context = {
      previous: selection.previous,
      next: selection.next
    }
    const cacheKey = createGrammarCacheKey(
      article.id,
      selection.sentence,
      context
    )
    if (!force && grammarLoadingKeyRef.current === cacheKey) return
    const requestId = ++grammarRequestIdRef.current
    setGrammarSelection(selection)
    setGrammarAnalysis(null)
    setGrammarError('')
    setGrammarCached(false)
    setGrammarLoading(false)

    if (!force) {
      try {
        const cached = await getGrammarAnalysis(cacheKey)
        if (requestId !== grammarRequestIdRef.current) return
        if (
          cached &&
          cached.styleVersion === GRAMMAR_STYLE_VERSION &&
          cached.sentence === selection.sentence
        ) {
          setGrammarAnalysis(cached.analysis)
          setGrammarCached(true)
          return
        }
      } catch {
        // A cache read failure should not prevent a fresh analysis request.
      }
    }

    if (!settings.workerUrl.trim() || !settings.accessPasscode.trim()) {
      grammarLoadingKeyRef.current = ''
      return
    }

    grammarLoadingKeyRef.current = cacheKey
    setGrammarLoading(true)
    try {
      const response = await requestGrammarAnalysis(
        settings,
        grammarRequestFromArticle(article, selection.sentence, context)
      )
      const record = {
        cacheKey,
        articleId: article.id,
        sentence: selection.sentence,
        contextHash: createGrammarContextHash(selection.sentence, context),
        styleVersion: GRAMMAR_STYLE_VERSION,
        analysis: response.analysis,
        model: response.model,
        createdAt: new Date().toISOString()
      }
      await saveGrammarAnalysis(record)
      if (requestId !== grammarRequestIdRef.current) return
      setGrammarAnalysis(response.analysis)
      setGrammarCached(false)
    } catch (caught) {
      if (requestId !== grammarRequestIdRef.current) return
      setGrammarError(
        caught instanceof Error
          ? caught.message
          : '语法解析暂时不可用，请稍后重试。'
      )
    } finally {
      if (requestId === grammarRequestIdRef.current) {
        setGrammarLoading(false)
        grammarLoadingKeyRef.current = ''
      }
    }
  }

  function selectGrammarSentence(
    globalSentenceIndex: number,
    sentence: string,
    paragraphIndex: number,
    sentenceIndex: number
  ) {
    const selection: GrammarSelection = {
      globalSentenceIndex,
      paragraphIndex,
      sentenceIndex,
      sentence,
      previous: queue[globalSentenceIndex - 1]?.text ?? '',
      next: queue[globalSentenceIndex + 1]?.text ?? ''
    }
    void loadGrammarAnalysis(selection)
  }

  async function generateTranslations(force = false) {
    if (!article) return
    if (!settings.workerUrl.trim() || !settings.accessPasscode.trim()) {
      showToast('请先在设置中填写 Worker 地址和访问口令')
      return
    }
    setTranslationBusy(true)
    setTranslationError('')
    const total = article.paragraphs.length
    setTranslationProgress({ done: 0, total })
    try {
      await translateMissingParagraphs(
        article,
        force ? {} : translations,
        {
          workerUrl: settings.workerUrl,
          accessPasscode: settings.accessPasscode
        },
        {
          force,
          onProgress: (done, progressTotal) =>
            setTranslationProgress({ done, total: progressTotal })
        }
      )
      showToast(force ? '参考译文已更新' : '参考译文已生成并缓存')
    } catch (caught) {
      setTranslationError(
        caught instanceof Error ? caught.message : '译文生成失败，请稍后重试。'
      )
    } finally {
      try {
        const records = await listTranslationRecords(article.id)
        setTranslations(
          Object.fromEntries(
            records.map((record) => [record.paragraphIndex, record.textZh])
          )
        )
        setTranslationStyleStale(hasOutdatedTranslationStyle(records))
      } catch {
        showToast('读取已缓存译文失败')
      } finally {
        setTranslationBusy(false)
        setTranslationProgress(null)
      }
    }
  }

  function newAnnotationId(prefix: string): string {
    return `${prefix}-${globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(16).slice(2)}`}`
  }

  function rememberAnnotationAction(
    action: 'create' | 'delete',
    record: AnnotationRecord
  ) {
    annotationRedoRef.current = []
    setAnnotationRedoCount(0)
    annotationHistoryRef.current = [
      ...annotationHistoryRef.current,
      { action, record }
    ].slice(-40)
    setAnnotationHistoryCount(annotationHistoryRef.current.length)
  }

  async function createStroke(
    paragraphIndex: number,
    tool: AnnotationTool,
    color: AnnotationColor,
    width: number,
    points: AnnotationPoint[]
  ) {
    if (!article) return
    const now = new Date().toISOString()
    const record: StrokeAnnotation = {
      id: newAnnotationId('stroke'),
      articleId: article.id,
      paragraphIndex,
      type: 'stroke',
      tool,
      color,
      width,
      coordinateSpace: 'article',
      points,
      createdAt: now,
      updatedAt: now
    }
    await saveAnnotation(record)
    setAnnotations((current) => [...current, record])
    rememberAnnotationAction('create', record)
  }

  async function removeAnnotation(
    annotation: AnnotationRecord,
    remember = true
  ) {
    await deleteAnnotation(annotation.id)
    setAnnotations((current) =>
      current.filter((item) => item.id !== annotation.id)
    )
    if (remember) rememberAnnotationAction('delete', annotation)
    if (
      annotation.type === 'sticky' &&
      annotationComposer?.existing?.id === annotation.id
    ) {
      setAnnotationComposer(null)
    }
  }

  async function undoLastAnnotation() {
    const history = [...annotationHistoryRef.current]
    const last = history.pop()
    if (!last) {
      showToast('没有可撤销的圈画')
      return
    }
    annotationHistoryRef.current = history
    setAnnotationHistoryCount(history.length)
    if (last.action === 'create') {
      await deleteAnnotation(last.record.id)
      setAnnotations((current) =>
        current.filter((item) => item.id !== last.record.id)
      )
    } else {
      await saveAnnotation(last.record)
      setAnnotations((current) => [
        ...current.filter((item) => item.id !== last.record.id),
        last.record
      ])
    }
    annotationRedoRef.current = [
      ...annotationRedoRef.current,
      last
    ].slice(-40)
    setAnnotationRedoCount(annotationRedoRef.current.length)
    showToast('已撤销上一步')
  }

  async function redoLastAnnotation() {
    const redo = [...annotationRedoRef.current]
    const next = redo.pop()
    if (!next) {
      showToast('没有可重做的圈画')
      return
    }
    annotationRedoRef.current = redo
    setAnnotationRedoCount(redo.length)
    if (next.action === 'create') {
      await saveAnnotation(next.record)
      setAnnotations((current) => [
        ...current.filter((item) => item.id !== next.record.id),
        next.record
      ])
    } else {
      await deleteAnnotation(next.record.id)
      setAnnotations((current) =>
        current.filter((item) => item.id !== next.record.id)
      )
    }
    annotationHistoryRef.current = [
      ...annotationHistoryRef.current,
      next
    ].slice(-40)
    setAnnotationHistoryCount(annotationHistoryRef.current.length)
    showToast('已重做一步')
  }

  async function clearAnnotations() {
    if (!annotations.length) return
    if (!window.confirm('清空这篇文章的全部圈画和文字标注？此操作无法撤销。')) return
    await Promise.all(annotations.map((annotation) => deleteAnnotation(annotation.id)))
    setAnnotations([])
    setAnnotationComposer(null)
    annotationHistoryRef.current = []
    annotationRedoRef.current = []
    setAnnotationHistoryCount(0)
    setAnnotationRedoCount(0)
    showToast('本文圈画与文字标注已清空')
  }

  async function saveStickyAnnotation(
    target: AnnotationComposerTarget,
    text: string,
    color: AnnotationColor
  ) {
    if (!article) return
    const now = new Date().toISOString()
    let record: StickyAnnotation
    if (target.existing) {
      record = {
        ...target.existing,
        text,
        color,
        updatedAt: now
      }
      await saveAnnotation(record)
      setAnnotations((current) =>
        current.map((item) => (item.id === record.id ? record : item))
      )
    } else {
      record = {
        id: newAnnotationId('sticky'),
        articleId: article.id,
        paragraphIndex: target.paragraphIndex,
        type: 'sticky',
        x: target.x,
        y: target.y,
        color,
        text,
        createdAt: now,
        updatedAt: now
      }
      await saveAnnotation(record)
      setAnnotations((current) => [...current, record])
      rememberAnnotationAction('create', record)
    }
    setAnnotationComposer(null)
    showToast(target.existing ? '文字标注已更新' : '文字标注已保存')
  }

  async function deleteStickyAnnotation(annotation: StickyAnnotation) {
    if (!window.confirm('删除这条文字标注？')) return
    await removeAnnotation(annotation)
    showToast('文字标注已删除')
  }

  function openNote(anchor: NoteAnchor | null = null) {
    setNotesAnchor(anchor)
    setNotesOpen(true)
  }

  if (loading) return <LoadingState label="正在打开文章…" />
  if (!article) {
    return (
      <div className="page">
        <ErrorState
          title="这篇文章不在本机文章库中"
          message="它可能来自尚未同步的内容库，或是一个已移除的个人导入。"
          action={
            <Link className="button button--primary" to="/library">
              返回文章库
            </Link>
          }
        />
      </div>
    )
  }

  const favorite = favoriteIds.has(article.id)
  const missingTranslations = article.paragraphs.filter(
    (_, index) => !translations[index]?.trim()
  ).length
  const translationComplete = missingTranslations === 0
  const relayConfigured =
    Boolean(settings.workerUrl.trim()) && Boolean(settings.accessPasscode.trim())
  const mode = settings.displayMode
  const length = getArticleLength(article.wordCount)
  const activeBrushTool: AnnotationTool =
    annotationTool === 'marker'
      ? 'marker'
      : annotationTool === 'circle'
        ? 'circle'
        : 'pen'
  const activeStrokeWidth = getToolStrokeWidth(
    activeBrushTool,
    annotationBrushWidth
  )
  const brushControlDisabled =
    annotationTool === 'sticky' || annotationTool === 'eraser'
  const previewDiameter = Math.max(2, Math.min(24, activeStrokeWidth))
  const sourceType = getSourceType(article.source)
  const sourceRegion = getSourceRegion(article.source)
  const sourceTypeMeta = SOURCE_TYPE_META[sourceType]

  return (
    <div className="reader-page" data-topic={article.topic}>
      <header className="reader-topbar">
        <button type="button" className="reader-back" onClick={() => navigate(-1)}>
          <ArrowLeft size={18} /> 返回
        </button>
        <div className="reader-topbar__title">
          <span>{article.source.name}</span>
          <ChevronRight size={14} />
          <span>{article.section}</span>
        </div>
        <div className="reader-topbar__actions">
          <button
            type="button"
            className={`reader-action ${favorite ? 'is-active' : ''}`}
            onClick={() => void toggleFavorite(article.id)}
            aria-pressed={favorite}
            aria-label={favorite ? '取消收藏' : '收藏文章'}
          >
            <Bookmark size={18} fill={favorite ? 'currentColor' : 'none'} />
            <span>{favorite ? '已收藏' : '收藏'}</span>
          </button>
          <button
            type="button"
            className="reader-action"
            onClick={() => openNote()}
            aria-label={`笔记${notesForArticle.length ? ` ${notesForArticle.length}` : ''}`}
          >
            <NotebookPen size={18} />
            <span>笔记 {notesForArticle.length ? notesForArticle.length : ''}</span>
          </button>
          <button
            type="button"
            className={`reader-action ${grammarMode ? 'is-active' : ''}`}
            onClick={toggleGrammarMode}
            aria-label="语法解析"
            aria-pressed={grammarMode}
          >
            <Languages size={18} />
            <span>语法</span>
          </button>
          <button
            type="button"
            className={`reader-action ${annotationMode ? 'is-active' : ''}`}
            onClick={() => {
              if (annotationMode) {
                setAnnotationMode(false)
                setAnnotationComposer(null)
                return
              }
              if (mode === 'translation') void changeMode('bilingual')
              setGrammarMode(false)
              closeGrammarPanel()
              setAnnotationMode(true)
            }}
            aria-label="圈画标注"
            aria-pressed={annotationMode}
          >
            <PenLine size={18} />
            <span>圈画</span>
          </button>
          <button
            type="button"
            className="reader-action reader-action--speak"
            onClick={speech.resume}
            aria-label="开始朗读"
          >
            <Headphones size={18} />
            <span>朗读</span>
          </button>
        </div>
        <div className="reader-topbar__progress" aria-hidden="true">
          <span style={{ width: `${Math.max(2, scrollPercent * 100)}%` }} />
        </div>
      </header>

      {annotationMode && (
        <section className="annotation-toolbar" aria-label="圈画与标注工具">
          <div className="annotation-toolbar__inner">
            <div className="annotation-tool-group" role="group" aria-label="圈画工具">
              <button
                type="button"
                className={annotationTool === 'pen' ? 'is-active' : ''}
                aria-label="自由涂画"
                aria-pressed={annotationTool === 'pen'}
                onClick={() => setAnnotationTool('pen')}
              >
                <Pencil size={17} />
                <span>自由涂画</span>
              </button>
              <button
                type="button"
                className={annotationTool === 'circle' ? 'is-active' : ''}
                aria-label="自动画圈"
                aria-pressed={annotationTool === 'circle'}
                onClick={() => setAnnotationTool('circle')}
              >
                <Circle size={17} />
                <span>自动画圈</span>
              </button>
              <button
                type="button"
                className={annotationTool === 'marker' ? 'is-active' : ''}
                aria-label="荧光笔"
                aria-pressed={annotationTool === 'marker'}
                onClick={() => setAnnotationTool('marker')}
              >
                <Highlighter size={17} />
                <span>荧光笔</span>
              </button>
              <button
                type="button"
                className={annotationTool === 'sticky' ? 'is-active' : ''}
                aria-label="文字标注"
                aria-pressed={annotationTool === 'sticky'}
                onClick={() => setAnnotationTool('sticky')}
              >
                <StickyNote size={17} />
                <span>文字标注</span>
              </button>
              <button
                type="button"
                className={annotationTool === 'eraser' ? 'is-active' : ''}
                aria-label="橡皮擦"
                aria-pressed={annotationTool === 'eraser'}
                onClick={() => setAnnotationTool('eraser')}
              >
                <Eraser size={17} />
                <span>橡皮擦</span>
              </button>
            </div>

            <div className="annotation-color-group" role="group" aria-label="圈画颜色">
              {(Object.keys(ANNOTATION_COLORS) as AnnotationColor[]).map(
                (value) => (
                  <button
                    key={value}
                    type="button"
                    className={annotationColor === value ? 'is-active' : ''}
                    style={{ backgroundColor: ANNOTATION_COLORS[value].value }}
                    aria-label={`选择${ANNOTATION_COLORS[value].label}`}
                    aria-pressed={annotationColor === value}
                    onClick={() => setAnnotationColor(value)}
                  />
                )
              )}
            </div>

            <div
              className={`annotation-width-group ${brushControlDisabled ? 'is-disabled' : ''}`}
              role="group"
              aria-label="画笔粗细"
            >
              <span className="annotation-width-preview" aria-hidden="true">
                <i
                  style={{
                    width: `${previewDiameter}px`,
                    height: `${previewDiameter}px`,
                    backgroundColor: ANNOTATION_COLORS[annotationColor].value,
                    opacity: annotationTool === 'marker' ? 0.4 : 1
                  }}
                />
              </span>
              <label htmlFor="annotation-brush-width">粗细</label>
              <input
                id="annotation-brush-width"
                type="range"
                min={MIN_ANNOTATION_WIDTH}
                max={MAX_ANNOTATION_WIDTH}
                step={ANNOTATION_WIDTH_STEP}
                value={annotationBrushWidth}
                disabled={brushControlDisabled}
                aria-label="画笔粗细"
                aria-valuetext={`${activeStrokeWidth} 像素`}
                onChange={(event) =>
                  setAnnotationBrushWidth(
                    normalizeAnnotationWidth(event.target.value)
                  )
                }
              />
              <span className="annotation-width-value">
                {activeStrokeWidth.toFixed(1).replace(/\.0$/, '')}px
              </span>
            </div>

            <div className="annotation-toolbar__actions">
              <button
                type="button"
                aria-label="撤销上一步"
                disabled={annotationHistoryCount === 0}
                onClick={() => void undoLastAnnotation()}
              >
                <Undo2 size={17} />
              </button>
              <button
                type="button"
                aria-label="重做上一步"
                disabled={annotationRedoCount === 0}
                onClick={() => void redoLastAnnotation()}
              >
                <Redo2 size={17} />
              </button>
              <button
                type="button"
                aria-label="清空本文圈画"
                disabled={annotations.length === 0}
                onClick={() => void clearAnnotations()}
              >
                <Trash2 size={17} />
              </button>
              <button
                type="button"
                className="annotation-done-button"
                aria-label="完成圈画"
                onClick={() => {
                  setAnnotationMode(false)
                  setAnnotationComposer(null)
                }}
              >
                <Check size={17} /> 完成
              </button>
            </div>
          </div>
        </section>
      )}

      <article className="reader-article">
        <header className="reader-article__header">
          <div className="reader-kicker">
            <span className="topic-pill">{TOPIC_META[article.topic].label}</span>
            <span
              className={`source-type-badge source-type-badge--${sourceType}`}
              title={sourceTypeMeta.description}
            >
              {sourceTypeMeta.label}
            </span>
            <span className={`kind-badge kind-badge--${article.kind}`}>
              {article.kind === 'full' ? <FileText size={14} /> : <Sparkles size={14} />}
              {article.kind === 'full' ? '全文精读' : '摘要速读'}
            </span>
            {article.imported && <span className="imported-badge">个人导入</span>}
          </div>
          <h1>{article.title}</h1>
          {article.deck && <p className="reader-article__deck">{article.deck}</p>}
          <div className="reader-byline">
            <span className="source-avatar">{article.source.name.charAt(0)}</span>
            <div>
              <strong>{article.author || article.source.name}</strong>
              <span>
                {article.source.name} · {formatDate(article.publishedAt)}
              </span>
            </div>
            <div className="reader-byline__stats">
              <span>
                <Clock3 size={15} /> {getLengthLabel(length)} · {article.readingMinutes} 分钟
              </span>
              <span>{article.wordCount} 词</span>
            </div>
          </div>

          <div className="reader-modebar">
            <div className="mode-switch" aria-label="阅读语言模式">
              {(
                [
                  ['original', '原文'],
                  ['bilingual', '双语'],
                  ['translation', '译文']
                ] as Array<[DisplayMode, string]>
              ).map(([value, label]) => (
                <button
                  type="button"
                  key={value}
                  className={mode === value ? 'is-active' : ''}
                  aria-pressed={mode === value}
                  onClick={() => changeMode(value)}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="reader-modebar__hint">
              <Languages size={16} />
              点任意英文词可查释义；暖黄色只标记当前选中的词
            </div>
          </div>

          {article.kind === 'brief' && (
            <aside className="brief-notice">
              <BookOpen size={20} />
              <p>
                <strong>这是“摘要速读”。</strong>
                该来源的公开订阅只提供了摘要文字，因此这里完整保留订阅实际提供的内容；没有越过来源页面抓取或绕过付费墙。
              </p>
            </aside>
          )}

          {mode !== 'original' && (
            <section className={`translation-banner ${translationError ? 'has-error' : ''}`}>
              <div className="translation-banner__icon">
                <Bot size={22} />
              </div>
              <div className="translation-banner__copy">
                <strong>
                  {translationBusy
                    ? `正在生成参考译文 ${translationProgress?.done ?? 0}/${translationProgress?.total ?? article.paragraphs.length}`
                    : translationComplete
                      ? translationStyleStale
                        ? '旧版直译可更新为自然中文'
                        : '参考译文已保存在本机'
                      : '需要生成 DeepSeek 参考译文'}
                </strong>
                <p>
                  {translationComplete
                    ? translationStyleStale
                      ? '检测到早期版本生成的逐词直译。点击“更新译文”会按新版自然中文规则重新翻译并覆盖旧缓存。'
                      : '新版译文按段缓存，之后离线也能查看。AI 译文用于理解与学习，不等同于出版方官方译本。'
                    : relayConfigured
                      ? `还有 ${missingTranslations} 段未翻译。只翻译缺少的段落，已缓存内容不会重复计费。`
                      : '请先前往设置填写 Cloudflare Worker 地址和访问口令；密钥不会保存在网页里。'}
                </p>
                {translationBusy && translationProgress && (
                  <div className="translation-progress">
                    <span
                      style={{
                        width: `${(translationProgress.done / Math.max(1, translationProgress.total)) * 100}%`
                      }}
                    />
                  </div>
                )}
                {translationError && <p className="translation-banner__error">{translationError}</p>}
              </div>
              <div className="translation-banner__actions">
                {!relayConfigured && !translationComplete ? (
                  <Link to="/settings" className="button button--primary button--small">
                    去配置
                  </Link>
                ) : translationComplete ? (
                  <button
                    type="button"
                    className={`button ${translationStyleStale ? 'button--primary' : 'button--soft'} button--small`}
                    disabled={translationBusy}
                    onClick={() => void generateTranslations(true)}
                  >
                    <RefreshCw size={15} />{' '}
                    {translationStyleStale ? '更新译文' : '重新翻译'}
                  </button>
                ) : (
                  <button
                    type="button"
                    className="button button--primary button--small"
                    disabled={translationBusy}
                    onClick={() => void generateTranslations(false)}
                  >
                    {translationBusy ? (
                      <LoaderCircle size={16} className="spin" />
                    ) : (
                      <Sparkles size={16} />
                    )}
                    {translationError ? '重试' : '生成译文'}
                  </button>
                )}
              </div>
            </section>
          )}
        </header>

        <div className="reader-body">
          <ArticleAnnotationLayer
            layoutKey={`${article.id}:${mode}`}
            enabled={annotationMode}
            tool={annotationTool}
            color={annotationColor}
            strokeWidth={activeStrokeWidth}
            annotations={annotations}
            onCreateStroke={(index, tool, color, width, points) =>
              void createStroke(index, tool, color, width, points)
            }
            onDeleteAnnotation={(annotation) =>
              void removeAnnotation(annotation)
            }
            onPlaceSticky={(index, x, y) =>
              setAnnotationComposer({ paragraphIndex: index, x, y })
            }
            onOpenSticky={(annotation) =>
              setAnnotationComposer({
                paragraphIndex: annotation.paragraphIndex,
                x: annotation.x,
                y: annotation.y,
                existing: annotation
              })
            }
          />
          {article.paragraphs.map((paragraph, paragraphIndex) => (
            <ReaderParagraph
              key={`${article.id}-${paragraphIndex}`}
              article={article}
              paragraph={paragraph}
              paragraphIndex={paragraphIndex}
              startGlobalIndex={paragraphStarts[paragraphIndex] ?? 0}
              mode={mode}
              translation={translations[paragraphIndex]}
              activeGlobalIndex={speech.activeIndex}
              selectedOccurrence={selectedWord?.occurrenceKey ?? null}
              grammarMode={grammarMode}
              activeGrammarIndex={
                grammarSelection?.globalSentenceIndex ?? null
              }
              vocabularyWords={vocabularyWords}
              onWordClick={(selection) => {
                if (!dictionaryIndex && !dictionaryLoading && !dictionaryAttempted) {
                  ensureDictionary()
                }
                setSelectedWord(selection)
              }}
              onGrammarSentence={selectGrammarSentence}
              onPlayFrom={speech.playFrom}
            />
          ))}
        </div>

        <footer className="reader-source-card">
          <div className="reader-source-card__mark">{article.source.name.charAt(0)}</div>
          <div>
            <span>来源与使用说明</span>
            <h2>{article.source.name}</h2>
            <p className="reader-source-card__classification">
              来源属性：{sourceTypeMeta.label}
              {sourceRegion
                ? ` · 机构所在地区：${SOURCE_REGION_META[sourceRegion].label}`
                : ''}
            </p>
            <p>{article.license}</p>
            <p className="reader-source-card__rights">{article.source.rights}</p>
          </div>
          <div className="reader-source-card__actions">
            {!article.imported && (
              <a
                href={article.url}
                target="_blank"
                rel="noreferrer"
                className="button button--primary"
              >
                查看来源页面 <ExternalLink size={16} />
              </a>
            )}
            <button
              type="button"
              className="button button--soft"
              onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            >
              回到顶部
            </button>
          </div>
        </footer>
      </article>

      <SpeechPlayer
        queue={queue}
        status={speech.status}
        activeIndex={speech.activeIndex}
        rate={settings.speechRate}
        voiceName={speech.selectedVoice?.name}
        onPlay={speech.resume}
        onPause={speech.pause}
        onStop={speech.stop}
        onPrevious={speech.previous}
        onNext={speech.next}
        onRateChange={(speechRate) => void updateSettings({ speechRate })}
      />

      <WordLookupPanel
        articleId={article.id}
        articleTitle={article.title}
        selection={selectedWord}
        dictionaryIndex={dictionaryIndex}
        dictionaryLoading={dictionaryLoading}
        settings={settings}
        onClose={() => setSelectedWord(null)}
        onReadSentence={(globalIndex) => {
          setSelectedWord(null)
          speech.playFrom(globalIndex)
        }}
        onAddNote={(anchor) => {
          setSelectedWord(null)
          openNote(anchor)
        }}
        onDataChanged={refreshUserData}
        showToast={showToast}
      />

      <NotesDrawer
        open={notesOpen}
        article={article}
        notes={notesForArticle}
        initialAnchor={notesAnchor}
        onClose={() => setNotesOpen(false)}
        onDataChanged={refreshUserData}
        showToast={showToast}
      />

      <AnnotationComposer
        target={annotationComposer}
        initialColor={annotationColor}
        onClose={() => setAnnotationComposer(null)}
        onSave={(target, text, color) =>
          void saveStickyAnnotation(target, text, color)
        }
        onDelete={(annotation) => void deleteStickyAnnotation(annotation)}
      />

      {grammarMode && grammarSelection && (
        <GrammarPanel
          sentence={grammarSelection.sentence}
          analysis={grammarAnalysis}
          loading={grammarLoading}
          error={grammarError}
          relayConfigured={relayConfigured}
          cached={grammarCached}
          onClose={closeGrammarPanel}
          onRetry={() => void loadGrammarAnalysis(grammarSelection, true)}
        />
      )}
    </div>
  )
}
