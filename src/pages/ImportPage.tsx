import {
  CheckCircle2,
  ClipboardPaste,
  FilePlus2,
  Globe2,
  Link2,
  LoaderCircle,
  LockKeyhole,
  ShieldCheck,
  Sparkles
} from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useApp } from '../context/AppContext'
import { estimateReadingMinutes, countWords } from '../lib/text'
import {
  hashText,
  requestExtractedArticle,
  type ExtractedArticleResult
} from '../lib/translation'
import { TOPIC_META } from '../lib/presentation'
import type { Article, Topic } from '../types'

type ImportMode = 'paste' | 'link'

function makeId(): string {
  return `import-${globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(16).slice(2)}`}`
}

function splitImportedParagraphs(raw: string): string[] {
  const normalized = raw.replace(/\r\n?/g, '\n').trim()
  if (!normalized) return []
  const blankLineParts = normalized
    .split(/\n\s*\n+/)
    .map((paragraph) => paragraph.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
  if (blankLineParts.length > 1) return blankLineParts
  return normalized
    .split(/\n+/)
    .map((paragraph) => paragraph.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
}

export function ImportPage() {
  const {
    settings,
    addImportedArticle,
    showToast
  } = useApp()
  const navigate = useNavigate()
  const [mode, setMode] = useState<ImportMode>('paste')
  const [title, setTitle] = useState('')
  const [sourceName, setSourceName] = useState('个人导入')
  const [author, setAuthor] = useState('')
  const [topic, setTopic] = useState<Topic>('culture')
  const [body, setBody] = useState('')
  const [url, setUrl] = useState('')
  const [linkResult, setLinkResult] = useState<ExtractedArticleResult | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const relayConfigured =
    Boolean(settings.workerUrl.trim()) && Boolean(settings.accessPasscode.trim())

  function buildArticle({
    articleTitle,
    articleSource,
    articleAuthor,
    articleUrl,
    paragraphs,
    publishedAt
  }: {
    articleTitle: string
    articleSource: string
    articleAuthor?: string
    articleUrl: string
    paragraphs: string[]
    publishedAt?: string
  }): Article {
    const now = new Date().toISOString()
    const plainText = paragraphs.join(' ')
    const wordCount = countWords(plainText)
    const hostname = (() => {
      try {
        return new URL(articleUrl).hostname.replace(/^www\./, '')
      } catch {
        return ''
      }
    })()
    return {
      id: makeId(),
      title: articleTitle.trim(),
      deck: paragraphs[0]?.slice(0, 200),
      source: {
        id: 'personal-import',
        name: articleSource || '个人导入',
        homepage: hostname ? `https://${hostname}` : '',
        rights: '用户在本机导入的私人阅读内容，不上传题库或公共服务器。',
        sourceType: 'personal'
      },
      section: '个人导入',
      topic,
      publishedAt: publishedAt && Number.isFinite(Date.parse(publishedAt)) ? new Date(publishedAt).toISOString() : now,
      ingestedAt: now,
      kind: 'full',
      url: articleUrl || `https://local.english-reader.invalid/${encodeURIComponent(articleTitle)}`,
      author: articleAuthor?.trim() || undefined,
      wordCount,
      readingMinutes: estimateReadingMinutes(wordCount),
      paragraphs,
      tags: ['个人导入', TOPIC_META[topic].short],
      license: '私人导入 · 仅保存在当前设备',
      imported: true,
      contentHash: hashText(`${articleTitle}\n${plainText}`)
    }
  }

  async function importPasted(event: FormEvent) {
    event.preventDefault()
    setError('')
    const paragraphs = splitImportedParagraphs(body)
    if (!title.trim()) {
      setError('请填写文章标题。')
      return
    }
    if (paragraphs.length === 0 || countWords(paragraphs.join(' ')) < 8) {
      setError('请粘贴至少一句完整的英文正文，建议保留原有段落换行。')
      return
    }
    setBusy(true)
    try {
      const article = buildArticle({
        articleTitle: title,
        articleSource: sourceName || '个人导入',
        articleAuthor: author,
        articleUrl: '',
        paragraphs
      })
      await addImportedArticle(article)
      navigate(`/read/${article.id}`)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '保存失败，请检查浏览器存储空间。')
    } finally {
      setBusy(false)
    }
  }

  async function extractLink(event: FormEvent) {
    event.preventDefault()
    setError('')
    setLinkResult(null)
    if (!relayConfigured) {
      setError('公开链接提取需要通过 Cloudflare Worker 访问，请先完成设置。')
      return
    }
    try {
      const parsed = new URL(url)
      if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error()
    } catch {
      setError('请输入以 http:// 或 https:// 开头的完整公开文章链接。')
      return
    }
    setBusy(true)
    try {
      const result = await requestExtractedArticle(
        {
          workerUrl: settings.workerUrl,
          accessPasscode: settings.accessPasscode
        },
        url.trim()
      )
      if (!result.paragraphs?.length) throw new Error('页面中没有提取到可读正文')
      setLinkResult(result)
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : '链接提取失败，请改用“粘贴全文”方式。'
      )
    } finally {
      setBusy(false)
    }
  }

  async function confirmLinkImport() {
    if (!linkResult) return
    setBusy(true)
    setError('')
    try {
      const hostname = new URL(url).hostname.replace(/^www\./, '')
      const article = buildArticle({
        articleTitle: linkResult.title || hostname,
        articleSource: linkResult.siteName || hostname,
        articleAuthor: linkResult.byline,
        articleUrl: url.trim(),
        paragraphs: linkResult.paragraphs.map((paragraph) => paragraph.trim()).filter(Boolean),
        publishedAt: linkResult.publishedAt
      })
      await addImportedArticle(article)
      showToast('链接文章已保存到本机')
      navigate(`/read/${article.id}`)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '保存失败')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="page import-page">
      <header className="page-heading">
        <p className="eyebrow">PERSONAL IMPORT</p>
        <h1>导入自己的外刊</h1>
        <p>
          课程阅读、订阅邮件或个人收藏都可以放进同一个阅读器。导入内容只写入当前设备的
          IndexedDB，不会出现在公开 GitHub 仓库，也不会自动同步给其他设备。
        </p>
      </header>

      <div className="import-mode-switch" role="tablist" aria-label="导入方式">
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'paste'}
          className={mode === 'paste' ? 'is-active' : ''}
          onClick={() => {
            setMode('paste')
            setError('')
          }}
        >
          <ClipboardPaste size={20} />
          <span>
            <strong>粘贴全文</strong>
            最可靠，不需要联网翻译
          </span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'link'}
          className={mode === 'link' ? 'is-active' : ''}
          onClick={() => {
            setMode('link')
            setError('')
          }}
        >
          <Link2 size={20} />
          <span>
            <strong>公开链接提取</strong>
            仅限可公开访问的文章
          </span>
        </button>
      </div>

      {mode === 'paste' ? (
        <form className="import-form card-surface" onSubmit={importPasted}>
          <div className="import-form__grid">
            <label className="field field--wide">
              <span>文章标题 *</span>
              <input
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="例如：Why Cities Need More Trees"
                maxLength={240}
              />
            </label>
            <label className="field">
              <span>来源 / 出版方</span>
              <input
                value={sourceName}
                onChange={(event) => setSourceName(event.target.value)}
                placeholder="例如：The Economist"
                maxLength={80}
              />
            </label>
            <label className="field">
              <span>作者（可选）</span>
              <input
                value={author}
                onChange={(event) => setAuthor(event.target.value)}
                placeholder="作者或栏目"
                maxLength={100}
              />
            </label>
            <label className="field">
              <span>主题</span>
              <select value={topic} onChange={(event) => setTopic(event.target.value as Topic)}>
                {(Object.keys(TOPIC_META) as Topic[]).map((value) => (
                  <option key={value} value={value}>
                    {TOPIC_META[value].label}
                  </option>
                ))}
              </select>
            </label>
            <label className="field field--wide">
              <span>英文正文 *</span>
              <textarea
                value={body}
                onChange={(event) => setBody(event.target.value)}
                rows={14}
                placeholder={'Paste the English article here…\n\nKeep blank lines between paragraphs. Markdown headings and navigation text are best removed before importing.'}
              />
              <small>用空行分隔段落。正文越长，预计阅读时间和词数越准确。</small>
            </label>
          </div>
          {error && <div className="inline-alert">{error}</div>}
          <div className="import-form__footer">
            <div className="privacy-pill">
              <LockKeyhole size={16} /> 仅保存在本机，不上传导入正文
            </div>
            <button type="submit" className="button button--primary button--large" disabled={busy}>
              {busy ? <LoaderCircle size={18} className="spin" /> : <FilePlus2 size={18} />}
              保存并开始阅读
            </button>
          </div>
        </form>
      ) : (
        <div className="link-import card-surface">
          {!relayConfigured && (
            <div className="inline-alert inline-alert--info">
              <Globe2 size={18} />
              链接提取依赖你的 Cloudflare Worker。<Link to="/settings">先完成 Worker 设置 →</Link>
            </div>
          )}
          <form onSubmit={extractLink} className="link-import__form">
            <label className="field">
              <span>公开文章链接</span>
              <div className="link-input">
                <Globe2 size={18} />
                <input
                  type="url"
                  value={url}
                  onChange={(event) => setUrl(event.target.value)}
                  placeholder="https://example.com/public-article"
                />
              </div>
            </label>
            <button type="submit" className="button button--primary" disabled={busy || !relayConfigured}>
              {busy ? <LoaderCircle size={17} className="spin" /> : <Sparkles size={17} />}
              提取可读正文
            </button>
          </form>
          <div className="import-rules">
            <ShieldCheck size={20} />
            <p>
              Worker 只访问公网 HTTP/HTTPS 页面，并拒绝本机、内网和元数据地址。付费墙、登录页或明确禁止自动访问的页面不会被绕过；
              如果提取失败，请复制你有权阅读的正文使用“粘贴全文”。
            </p>
          </div>
          {error && <div className="inline-alert">{error}</div>}
          {linkResult && (
            <section className="link-preview">
              <div className="link-preview__heading">
                <CheckCircle2 size={22} />
                <div>
                  <span>已提取 {linkResult.paragraphs.length} 段</span>
                  <h2>{linkResult.title}</h2>
                  <p>
                    {linkResult.siteName || new URL(url).hostname}
                    {linkResult.byline ? ` · ${linkResult.byline}` : ''}
                  </p>
                </div>
              </div>
              <p className="link-preview__excerpt">{linkResult.paragraphs[0]?.slice(0, 500)}</p>
              <div className="link-preview__actions">
                <label>
                  主题
                  <select value={topic} onChange={(event) => setTopic(event.target.value as Topic)}>
                    {(Object.keys(TOPIC_META) as Topic[]).map((value) => (
                      <option key={value} value={value}>
                        {TOPIC_META[value].short}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  className="button button--primary button--large"
                  disabled={busy}
                  onClick={() => void confirmLinkImport()}
                >
                  {busy ? <LoaderCircle size={18} className="spin" /> : <FilePlus2 size={18} />}
                  确认导入并阅读
                </button>
              </div>
            </section>
          )}
        </div>
      )}

      <aside className="import-tips">
        <h2>导入前的三个小提示</h2>
        <div>
          <span>01</span>
          <p>
            <strong>版权属于原作者。</strong>请只导入你有权保存的个人学习材料，不要把受版权保护的付费文章重新发布到公开仓库。
          </p>
        </div>
        <div>
          <span>02</span>
          <p>
            <strong>长文也能离线保存。</strong>导入后正文、笔记与已生成译文都在本机；重新安装浏览器或清除站点数据前请先导出备份。
          </p>
        </div>
        <div>
          <span>03</span>
          <p>
            <strong>导入文章不进入内置每日内容库。</strong>它只属于这台设备，也不会改变其他人的文章列表。
          </p>
        </div>
      </aside>
    </div>
  )
}
