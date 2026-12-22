import {
  BookOpenCheck,
  Check,
  Headphones,
  LoaderCircle,
  NotebookPen,
  Sparkles,
  Volume2,
  X
} from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import type {
  ContextualExplanation,
  DictionaryEntry,
  ReaderSettings,
  VocabularyEntry
} from '../types'
import type { DictionaryIndex } from '../lib/dictionary'
import { findDictionaryEntry } from '../lib/dictionary'
import {
  recordVocabularyLookup,
  updateVocabulary
} from '../lib/db'
import { requestContextExplanation } from '../lib/translation'
import type { WordToken } from '../lib/text'
import type { NoteAnchor } from '../types'

export interface WordSelection {
  token: WordToken
  paragraphIndex: number
  sentenceIndex: number
  globalSentenceIndex: number
  sentence: string
  occurrenceKey: string
}

interface WordLookupPanelProps {
  articleId: string
  articleTitle: string
  selection: WordSelection | null
  dictionaryIndex: DictionaryIndex | null
  dictionaryLoading: boolean
  settings: ReaderSettings
  onClose: () => void
  onReadSentence: (globalSentenceIndex: number) => void
  onAddNote: (anchor: NoteAnchor) => void
  onDataChanged: () => Promise<void>
  showToast: (message: string) => void
}

export function WordLookupPanel({
  articleId,
  articleTitle,
  selection,
  dictionaryIndex,
  dictionaryLoading,
  settings,
  onClose,
  onReadSentence,
  onAddNote,
  onDataChanged,
  showToast
}: WordLookupPanelProps) {
  const [localEntry, setLocalEntry] = useState<DictionaryEntry | null>(null)
  const [vocabularyEntry, setVocabularyEntry] = useState<VocabularyEntry | null>(null)
  const [contextual, setContextual] = useState<ContextualExplanation | null>(null)
  const [explaining, setExplaining] = useState(false)
  const [error, setError] = useState('')
  const recordedKeyRef = useRef('')

  const relayConfigured =
    Boolean(settings.workerUrl.trim()) && Boolean(settings.accessPasscode.trim())

  useEffect(() => {
    if (!selection) {
      recordedKeyRef.current = ''
      return
    }
    setContextual(null)
    setError('')
    setVocabularyEntry(null)
  }, [selection])

  const explainWithAi = useCallback(async () => {
    if (!selection) return
    if (!relayConfigured) {
      setError('请先在“设置”中配置 Cloudflare Worker 和访问口令。')
      return
    }
    setExplaining(true)
    setError('')
    try {
      const response = await requestContextExplanation(settings, {
        word: selection.token.value,
        sentence: selection.sentence,
        articleTitle
      })
      setContextual(response.explanation)
      const updated = await updateVocabulary(selection.token.normalized, {
        contextualMeaning: response.explanation.contextualMeaning,
        collocation: response.explanation.collocation,
        example: response.explanation.example
      })
      if (updated) setVocabularyEntry(updated)
      await onDataChanged()
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : 'AI 语境释义暂时不可用，请稍后重试。'
      )
    } finally {
      setExplaining(false)
    }
  }, [articleTitle, onDataChanged, relayConfigured, selection, settings])

  useEffect(() => {
    if (!selection || dictionaryLoading) return
    if (recordedKeyRef.current === selection.occurrenceKey) return
    recordedKeyRef.current = selection.occurrenceKey
    let cancelled = false

    const entry = dictionaryIndex
      ? findDictionaryEntry(selection.token.normalized, dictionaryIndex) ?? null
      : null
    setLocalEntry(entry)

    async function recordLookup() {
      const saved = await recordVocabularyLookup({
        word: selection!.token.normalized,
        displayWord: selection!.token.value,
        phonetic: entry?.phonetic,
        definitionZh: entry?.translation ?? '本地词典未收录，正在等待语境释义',
        articleId,
        articleTitle,
        sentence: selection!.sentence
      })
      if (cancelled) return
      setVocabularyEntry(saved)
      await onDataChanged()
      if (!entry && relayConfigured) await explainWithAi()
    }

    void recordLookup()
    return () => {
      cancelled = true
    }
  }, [
    articleId,
    articleTitle,
    dictionaryIndex,
    dictionaryLoading,
    explainWithAi,
    onDataChanged,
    relayConfigured,
    selection
  ])

  if (!selection) return null

  const displayTranslation =
    contextual?.contextualMeaning || localEntry?.translation || vocabularyEntry?.definitionZh

  function pronounceWord() {
    if (!('speechSynthesis' in window) || !('SpeechSynthesisUtterance' in window)) {
      showToast('此浏览器不支持系统发音。')
      return
    }
    window.speechSynthesis.cancel()
    const utterance = new SpeechSynthesisUtterance(selection!.token.value)
    utterance.lang = 'en-US'
    utterance.rate = 0.82
    window.speechSynthesis.speak(utterance)
  }

  async function toggleMastered() {
    if (!vocabularyEntry) return
    const updated = await updateVocabulary(vocabularyEntry.id, {
      mastered: !vocabularyEntry.mastered
    })
    if (updated) setVocabularyEntry(updated)
    await onDataChanged()
    showToast(updated?.mastered ? '已标记为掌握' : '已移回待复习')
  }

  const noteAnchor: NoteAnchor = {
    paragraphIndex: selection.paragraphIndex,
    sentenceIndex: selection.sentenceIndex,
    word: selection.token.value,
    quote: selection.sentence
  }

  return (
    <>
      <button
        type="button"
        className="word-panel-backdrop"
        aria-label="关闭单词释义"
        onClick={onClose}
      />
      <aside className="word-panel" role="dialog" aria-label={`${selection.token.value} 的释义`}>
        <div className="word-panel__handle" aria-hidden="true" />
        <header className="word-panel__header">
          <div>
            <p className="eyebrow">WORD LOOKUP</p>
            <div className="word-panel__word-row">
              <h2>{selection.token.value}</h2>
              <button type="button" className="icon-button" onClick={pronounceWord} aria-label="朗读单词">
                <Volume2 size={19} />
              </button>
            </div>
            <p className="word-panel__phonetic">
              {localEntry?.phonetic || (dictionaryLoading ? '正在查本地词典…' : '')}
            </p>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="关闭释义面板">
            <X size={21} />
          </button>
        </header>

        <div className="word-panel__scroll">
          <section className="meaning-card">
            <span className="meaning-card__label">本地英汉释义</span>
            {dictionaryLoading ? (
              <p className="muted-line">
                <LoaderCircle size={16} className="spin" /> 正在打开离线词典
              </p>
            ) : displayTranslation ? (
              <p className="meaning-card__translation">{displayTranslation}</p>
            ) : (
              <p className="muted-line">离线常用词典暂未收录这个词。</p>
            )}
          </section>

          <section className="context-quote">
            <span>原文语境</span>
            <p>“{selection.sentence}”</p>
          </section>

          {contextual && (
            <section className="ai-context-card">
              <div className="ai-context-card__heading">
                <Sparkles size={17} />
                <strong>DeepSeek 语境释义</strong>
              </div>
              <p>{contextual.contextualMeaning}</p>
              {contextual.partOfSpeech && (
                <span className="grammar-tag">{contextual.partOfSpeech}</span>
              )}
              {contextual.collocation && (
                <p className="ai-context-card__detail">
                  <b>常见搭配</b> {contextual.collocation}
                </p>
              )}
              {contextual.explanation && (
                <p className="ai-context-card__detail">{contextual.explanation}</p>
              )}
              {contextual.example && (
                <p className="ai-context-card__example">例：{contextual.example}</p>
              )}
            </section>
          )}

          {explaining && (
            <div className="inline-loading" role="status">
              <LoaderCircle size={17} className="spin" />
              正在结合上下文判断词义…
            </div>
          )}
          {error && (
            <div className="inline-alert" role="alert">
              {error}
            </div>
          )}
          {!contextual && !explaining && (
            <button
              type="button"
              className="button button--soft button--full"
              onClick={() => void explainWithAi()}
            >
              <Sparkles size={17} />
              {relayConfigured ? '用 DeepSeek 解释此处语境' : '配置 AI 语境释义'}
            </button>
          )}

          <div className="word-panel__actions">
            <button
              type="button"
              className="button button--soft"
              onClick={() => onReadSentence(selection.globalSentenceIndex)}
            >
              <Headphones size={17} /> 朗读本句
            </button>
            <button
              type="button"
              className="button button--soft"
              onClick={() => onAddNote(noteAnchor)}
            >
              <NotebookPen size={17} /> 记笔记
            </button>
          </div>

          {vocabularyEntry && (
            <section className="vocab-save-state">
              <div>
                <BookOpenCheck size={18} />
                <span>
                  已收入生词本 · 查询 {vocabularyEntry.lookupCount} 次
                </span>
              </div>
              <button
                type="button"
                className={`button button--small ${vocabularyEntry.mastered ? 'is-mastered' : ''}`}
                onClick={() => void toggleMastered()}
              >
                <Check size={16} />
                {vocabularyEntry.mastered ? '已掌握' : '标记掌握'}
              </button>
            </section>
          )}

          <Link to="/vocabulary" className="text-link word-panel__vocab-link" onClick={onClose}>
            打开生词本查看全部
          </Link>
        </div>
      </aside>
    </>
  )
}
