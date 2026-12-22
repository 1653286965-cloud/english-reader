import {
  CheckCircle2,
  CloudOff,
  Database,
  HardDriveDownload,
  Trash2,
  Wifi,
  WifiOff
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArticleCard } from '../components/ArticleCard'
import { LoadingState } from '../components/States'
import { useApp } from '../context/AppContext'

export function OfflinePage() {
  const {
    curatedArticles,
    importedArticles,
    loading,
    removeImportedArticle,
    showToast
  } = useApp()
  const [online, setOnline] = useState(navigator.onLine)
  const [persisted, setPersisted] = useState<boolean | null>(null)
  const [usageLabel, setUsageLabel] = useState('')

  useEffect(() => {
    const update = () => setOnline(navigator.onLine)
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
    navigator.storage?.persisted?.().then(setPersisted).catch(() => setPersisted(null))
    navigator.storage
      ?.estimate?.()
      .then((estimate) => {
        if (estimate.usage) {
          setUsageLabel(`${(estimate.usage / 1024 / 1024).toFixed(1)} MB`)
        }
      })
      .catch(() => undefined)
    return () => {
      window.removeEventListener('online', update)
      window.removeEventListener('offline', update)
    }
  }, [])

  async function requestPersistentStorage() {
    if (!navigator.storage?.persist) {
      showToast('当前浏览器不支持持久存储申请，请定期导出备份。')
      return
    }
    const granted = await navigator.storage.persist()
    setPersisted(granted)
    showToast(granted ? '浏览器已允许更持久地保留本站数据' : '浏览器暂未授予持久存储，请定期导出备份')
  }

  async function removeImported(articleId: string, title: string) {
    if (!window.confirm(`从本机移除《${title}》？相关笔记和译文也会一并移除。`)) return
    await removeImportedArticle(articleId)
  }

  if (loading) return <LoadingState />

  return (
    <div className="page offline-page">
      <header className="page-heading">
        <p className="eyebrow">OFFLINE LIBRARY</p>
        <h1>离线文章库</h1>
        <p>
          PWA 首次成功打开后会缓存应用、词典与当前内容库。已打开的译文、笔记、收藏、
          生词和个人导入都保存在这台 iPad 上。
        </p>
      </header>

      <section className="offline-status-grid">
        <article className="offline-status-card">
          <span className={`status-orb ${online ? 'is-online' : 'is-offline'}`}>
            {online ? <Wifi size={22} /> : <WifiOff size={22} />}
          </span>
          <div>
            <span>当前网络</span>
            <strong>{online ? '在线' : '离线，仍可阅读已缓存内容'}</strong>
          </div>
        </article>
        <article className="offline-status-card">
          <span className="status-orb">
            <HardDriveDownload size={22} />
          </span>
          <div>
            <span>预缓存内容</span>
            <strong>{curatedArticles.length} 篇内容库文章 + 离线词典</strong>
          </div>
        </article>
        <article className="offline-status-card">
          <span className="status-orb">
            <Database size={22} />
          </span>
          <div>
            <span>本机数据</span>
            <strong>
              {importedArticles.length} 篇个人导入{usageLabel ? ` · 约 ${usageLabel}` : ''}
            </strong>
          </div>
        </article>
      </section>

      <section className="offline-assurance-card">
        <div>
          <CloudOff size={25} />
          <div>
            <h2>断网时会怎样？</h2>
            <p>
              文章库、点词常用释义、朗读控制和已生成译文无需网络；只有“翻译新段落”和“AI
              语境释义”需要联网访问你的 Cloudflare Worker。
            </p>
          </div>
        </div>
        <button
          type="button"
          className="button button--primary"
          onClick={() => void requestPersistentStorage()}
        >
          <CheckCircle2 size={18} />
          {persisted ? '已申请持久存储' : '固定本机数据'}
        </button>
      </section>

      <section className="offline-section">
        <div className="section-heading">
          <div>
            <h2>全部内容库文章</h2>
            <p>首次打开 PWA 后由 Service Worker 自动预缓存</p>
          </div>
          <span className="availability-badge">
            <CheckCircle2 size={15} /> {curatedArticles.length} 篇已配置离线
          </span>
        </div>
        <div className="offline-summary-strip">
          <span>
            <strong>{curatedArticles.filter((item) => item.kind === 'full').length}</strong> 全文精读
          </span>
          <span>
            <strong>{curatedArticles.filter((item) => item.kind === 'brief').length}</strong> 摘要速读
          </span>
          <span>
            <strong>{curatedArticles.filter((item) => item.wordCount >= 650).length}</strong> 长篇
          </span>
          <Link to="/library" className="text-link">
            浏览文章库
          </Link>
        </div>
      </section>

      <section className="offline-section">
        <div className="section-heading">
          <div>
            <h2>我的个人导入</h2>
            <p>只保存在本机，不会进入公开仓库或同步到其他设备</p>
          </div>
          <Link to="/import" className="button button--soft button--small">
            导入新文章
          </Link>
        </div>
        {importedArticles.length ? (
          <div className="imported-list">
            {importedArticles.map((article) => (
              <div className="imported-list__item" key={article.id}>
                <ArticleCard article={article} variant="compact" />
                <button
                  type="button"
                  className="icon-button danger-button"
                  aria-label={`移除 ${article.title}`}
                  onClick={() => void removeImported(article.id, article.title)}
                >
                  <Trash2 size={18} />
                </button>
              </div>
            ))}
          </div>
        ) : (
          <div className="inline-empty">
            <Database size={22} />
            <p>
              还没有个人导入。你可以粘贴自己的英文文章，或在配置 Worker 后提取公开链接的可读正文。
            </p>
          </div>
        )}
      </section>
    </div>
  )
}
