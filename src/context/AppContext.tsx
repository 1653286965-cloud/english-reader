import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode
} from 'react'
import type {
  Article,
  NoteRecord,
  ReaderSettings,
  ReadingProgress,
  VocabularyEntry
} from '../types'
import { loadCuratedLibrary } from '../lib/data'
import {
  createDefaultReaderSettings,
  deleteImportedArticle,
  getReaderSettings,
  listFavorites,
  listImportedArticles,
  listNotes,
  listProgress,
  listVocabulary,
  saveFavorite,
  saveImportedArticle,
  saveReaderSettings
} from '../lib/db'
import { combineArticleSets } from '../lib/library'

interface AppContextValue {
  curatedArticles: Article[]
  importedArticles: Article[]
  articles: Article[]
  libraryGeneratedAt: string
  loading: boolean
  libraryError: string | null
  settings: ReaderSettings
  favoriteIds: Set<string>
  progressById: Record<string, ReadingProgress>
  vocabulary: VocabularyEntry[]
  notes: NoteRecord[]
  toastMessage: string
  showToast: (message: string) => void
  updateSettings: (patch: Partial<ReaderSettings>) => Promise<void>
  refreshUserData: () => Promise<void>
  toggleFavorite: (articleId: string) => Promise<boolean>
  addImportedArticle: (article: Article) => Promise<void>
  removeImportedArticle: (articleId: string) => Promise<void>
}

const AppContext = createContext<AppContextValue | null>(null)

export function AppProvider({ children }: { children: ReactNode }) {
  const [curatedArticles, setCuratedArticles] = useState<Article[]>([])
  const [importedArticles, setImportedArticles] = useState<Article[]>([])
  const [libraryGeneratedAt, setLibraryGeneratedAt] = useState('')
  const [loading, setLoading] = useState(true)
  const [libraryError, setLibraryError] = useState<string | null>(null)
  const [settings, setSettings] = useState<ReaderSettings>(() =>
    createDefaultReaderSettings()
  )
  const [favoriteIds, setFavoriteIds] = useState<Set<string>>(new Set())
  const [progressById, setProgressById] = useState<Record<string, ReadingProgress>>({})
  const [vocabulary, setVocabulary] = useState<VocabularyEntry[]>([])
  const [notes, setNotes] = useState<NoteRecord[]>([])
  const [toastMessage, setToastMessage] = useState('')
  const toastTimer = useRef<number | null>(null)

  const refreshUserData = useCallback(async () => {
    try {
      const [imported, favorites, progress, words, allNotes] = await Promise.all([
        listImportedArticles(),
        listFavorites(),
        listProgress(),
        listVocabulary(),
        listNotes()
      ])
      setImportedArticles(imported)
      setFavoriteIds(new Set(favorites.map((item) => item.articleId)))
      setProgressById(
        Object.fromEntries(progress.map((item) => [item.articleId, item]))
      )
      setVocabulary(words)
      setNotes(allNotes)
    } catch (error) {
      console.error('Failed to load local learning data', error)
    }
  }, [])

  useEffect(() => {
    let active = true
    const controller = new AbortController()

    async function bootstrap() {
      const [libraryResult, settingsResult] = await Promise.allSettled([
        loadCuratedLibrary(controller.signal),
        getReaderSettings()
      ])
      if (!active) return

      if (libraryResult.status === 'fulfilled') {
        setCuratedArticles(libraryResult.value.articles)
        setLibraryGeneratedAt(libraryResult.value.generatedAt)
        setLibraryError(null)
      } else if (!controller.signal.aborted) {
        setLibraryError(
          libraryResult.reason instanceof Error
            ? libraryResult.reason.message
            : '内容库加载失败'
        )
      }
      if (settingsResult.status === 'fulfilled') setSettings(settingsResult.value)
      await refreshUserData()
      if (active) setLoading(false)
    }

    bootstrap()
    return () => {
      active = false
      controller.abort()
    }
  }, [refreshUserData])

  useEffect(
    () => () => {
      if (toastTimer.current) window.clearTimeout(toastTimer.current)
    },
    []
  )

  const showToast = useCallback((message: string) => {
    setToastMessage(message)
    if (toastTimer.current) window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToastMessage(''), 2600)
  }, [])

  const updateSettings = useCallback(async (patch: Partial<ReaderSettings>) => {
    const current = await getReaderSettings()
    const nextSettings = { ...current, ...patch }
    setSettings(nextSettings)
    await saveReaderSettings(nextSettings)
  }, [])

  const toggleFavorite = useCallback(
    async (articleId: string) => {
      const next = !favoriteIds.has(articleId)
      await saveFavorite(articleId, next)
      setFavoriteIds((current) => {
        const copy = new Set(current)
        if (next) copy.add(articleId)
        else copy.delete(articleId)
        return copy
      })
      showToast(next ? '已加入收藏' : '已取消收藏')
      return next
    },
    [favoriteIds, showToast]
  )

  const addImportedArticle = useCallback(
    async (article: Article) => {
      await saveImportedArticle(article)
      setImportedArticles((current) => [
        { ...article, imported: true },
        ...current.filter((item) => item.id !== article.id)
      ])
      showToast('已保存到本机文章库')
    },
    [showToast]
  )

  const removeImportedArticle = useCallback(
    async (articleId: string) => {
      await deleteImportedArticle(articleId)
      setImportedArticles((current) => current.filter((item) => item.id !== articleId))
      await refreshUserData()
      showToast('已从本机文章库移除')
    },
    [refreshUserData, showToast]
  )

  const articles = useMemo(
    () => combineArticleSets(curatedArticles, importedArticles),
    [curatedArticles, importedArticles]
  )

  const value = useMemo<AppContextValue>(
    () => ({
      curatedArticles,
      importedArticles,
      articles,
      libraryGeneratedAt,
      loading,
      libraryError,
      settings,
      favoriteIds,
      progressById,
      vocabulary,
      notes,
      toastMessage,
      showToast,
      updateSettings,
      refreshUserData,
      toggleFavorite,
      addImportedArticle,
      removeImportedArticle
    }),
    [
      curatedArticles,
      importedArticles,
      articles,
      libraryGeneratedAt,
      loading,
      libraryError,
      settings,
      favoriteIds,
      progressById,
      vocabulary,
      notes,
      toastMessage,
      showToast,
      updateSettings,
      refreshUserData,
      toggleFavorite,
      addImportedArticle,
      removeImportedArticle
    ]
  )

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>
}

export function useApp(): AppContextValue {
  const value = useContext(AppContext)
  if (!value) throw new Error('useApp must be used inside AppProvider')
  return value
}
