import {
  Bot,
  CheckCircle2,
  Cloud,
  Download,
  Eye,
  EyeOff,
  Gauge,
  HardDrive,
  Info,
  KeyRound,
  MonitorDown,
  RefreshCw,
  Save,
  ShieldCheck,
  Upload,
  Volume2,
  Wifi,
  WifiOff
} from 'lucide-react'
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent
} from 'react'
import { useApp } from '../context/AppContext'
import { validateBackup } from '../lib/backup'
import {
  exportLocalBackup,
  importLocalBackup,
  listAnnotations
} from '../lib/db'
import {
  getSourceRegion,
  getSourceType,
  SOURCE_REGION_META,
  SOURCE_TYPE_META
} from '../lib/sources'
import type { DisplayMode } from '../types'

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>
}

function downloadBlob(blob: Blob, filename: string) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}

export function SettingsPage() {
  const {
    settings,
    updateSettings,
    curatedArticles,
    importedArticles,
    vocabulary,
    notes,
    favoriteIds,
    refreshUserData,
    showToast
  } = useApp()
  const [workerUrl, setWorkerUrl] = useState(settings.workerUrl)
  const [passcode, setPasscode] = useState(settings.accessPasscode)
  const [showPasscode, setShowPasscode] = useState(false)
  const [savingRelay, setSavingRelay] = useState(false)
  const [relayError, setRelayError] = useState('')
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([])
  const [online, setOnline] = useState(navigator.onLine)
  const [storageUsage, setStorageUsage] = useState('')
  const [annotationCount, setAnnotationCount] = useState(0)
  const [persisted, setPersisted] = useState<boolean | null>(null)
  const [importError, setImportError] = useState('')
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null)
  const importInputRef = useRef<HTMLInputElement>(null)

  const relayConfigured =
    Boolean(settings.workerUrl.trim()) && Boolean(settings.accessPasscode.trim())
  const sources = useMemo(() => {
    const map = new Map<
      string,
      { id: string; name: string; homepage: string; rights: string; count: number }
    >()
    for (const article of curatedArticles) {
      const existing = map.get(article.source.id)
      if (existing) existing.count += 1
      else map.set(article.source.id, { ...article.source, count: 1 })
    }
    return Array.from(map.values()).sort((a, b) => b.count - a.count)
  }, [curatedArticles])

  useEffect(() => {
    setWorkerUrl(settings.workerUrl)
    setPasscode(settings.accessPasscode)
  }, [settings.accessPasscode, settings.workerUrl])

  useEffect(() => {
    const synth = window.speechSynthesis
    if (!synth) return
    const refresh = () => {
      setVoices(synth.getVoices().filter((voice) => voice.lang.toLowerCase().startsWith('en')))
    }
    refresh()
    synth.addEventListener?.('voiceschanged', refresh)
    return () => synth.removeEventListener?.('voiceschanged', refresh)
  }, [])

  useEffect(() => {
    const update = () => setOnline(navigator.onLine)
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
    navigator.storage?.estimate?.().then((estimate) => {
      if (estimate.usage) setStorageUsage(`${(estimate.usage / 1024 / 1024).toFixed(1)} MB`)
    })
    navigator.storage?.persisted?.().then(setPersisted).catch(() => setPersisted(null))
    listAnnotations()
      .then((items) => setAnnotationCount(items.length))
      .catch(() => setAnnotationCount(0))
    const capturePrompt = (event: Event) => {
      event.preventDefault()
      setInstallPrompt(event as BeforeInstallPromptEvent)
    }
    window.addEventListener('beforeinstallprompt', capturePrompt)
    return () => {
      window.removeEventListener('online', update)
      window.removeEventListener('offline', update)
      window.removeEventListener('beforeinstallprompt', capturePrompt)
    }
  }, [])

  async function saveRelay() {
    setRelayError('')
    const normalizedUrl = workerUrl.trim().replace(/\/+$/, '')
    if (normalizedUrl) {
      try {
        const parsed = new URL(normalizedUrl)
        const isLocal = ['localhost', '127.0.0.1'].includes(parsed.hostname)
        if (parsed.protocol !== 'https:' && !(isLocal && parsed.protocol === 'http:')) {
          throw new Error()
        }
      } catch {
        setRelayError('请输入以 https:// 开头的有效 Worker 地址。')
        return
      }
    }
    if (normalizedUrl && !passcode.trim()) {
      setRelayError('填写 Worker 地址后，还需要设置访问口令。')
      return
    }
    setSavingRelay(true)
    try {
      await updateSettings({
        workerUrl: normalizedUrl,
        accessPasscode: passcode.trim()
      })
      showToast(normalizedUrl ? '翻译服务设置已保存在本机' : '已关闭云端翻译服务')
    } finally {
      setSavingRelay(false)
    }
  }

  function testVoice() {
    if (!('speechSynthesis' in window)) {
      showToast('当前浏览器不支持系统英语语音。')
      return
    }
    window.speechSynthesis.cancel()
    const utterance = new SpeechSynthesisUtterance(
      'This is a sample of the selected English reading voice.'
    )
    const voice = voices.find((item) => item.voiceURI === settings.voiceURI)
    if (voice) utterance.voice = voice
    utterance.lang = voice?.lang ?? 'en-US'
    utterance.rate = settings.speechRate
    window.speechSynthesis.speak(utterance)
  }

  async function exportBackup() {
    const backup = await exportLocalBackup()
    const blob = new Blob([JSON.stringify(backup, null, 2)], {
      type: 'application/json'
    })
    const date = new Date().toISOString().slice(0, 10)
    downloadBlob(blob, `english-reader-backup-${date}.json`)
    showToast('完整备份已导出（不包含访问口令与 Worker 地址）')
  }

  async function importBackup(event: ChangeEvent<HTMLInputElement>) {
    setImportError('')
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    try {
      const raw = JSON.parse(await file.text())
      const validation = validateBackup(raw)
      if (!validation.ok) {
        setImportError(validation.error)
        return
      }
      const confirmed = window.confirm(
        '恢复备份会整份替换当前设备上的收藏、进度、生词、笔记、个人导入和译文缓存。本机的 Worker 地址与访问口令不会被覆盖。确定继续吗？'
      )
      if (!confirmed) return
      await importLocalBackup(validation.backup)
      await refreshUserData()
      showToast('备份已恢复，正在使用恢复后的数据')
    } catch (error) {
      setImportError(
        error instanceof Error ? error.message : '备份文件无法读取，请确认文件完整。'
      )
    }
  }

  async function installApp() {
    if (!installPrompt) {
      showToast('请使用 Safari 的“分享 → 添加到主屏幕”，或浏览器地址栏的安装按钮。')
      return
    }
    await installPrompt.prompt()
    const choice = await installPrompt.userChoice
    if (choice.outcome === 'accepted') showToast('已接受安装')
    setInstallPrompt(null)
  }

  return (
    <div className="page settings-page">
      <header className="page-heading">
        <p className="eyebrow">SETTINGS & DATA</p>
        <h1>设置与本机数据</h1>
        <p>翻译代理、语音、显示方式与完整备份都在这里管理。所有设置只对当前设备生效。</p>
      </header>

      <div className="settings-layout">
        <nav className="settings-index" aria-label="设置分区">
          <a href="#translation">翻译服务</a>
          <a href="#speech">语音朗读</a>
          <a href="#display">阅读显示</a>
          <a href="#backup">备份恢复</a>
          <a href="#install">安装与离线</a>
          <a href="#privacy">隐私与来源</a>
        </nav>

        <div className="settings-content">
          <section id="translation" className="settings-card">
            <div className="settings-card__heading">
              <span className="settings-icon">
                <Bot size={21} />
              </span>
              <div>
                <h2>DeepSeek 参考译文</h2>
                <p>网页只连接你的 Cloudflare Worker；DeepSeek API Key 保存在 Worker Secret 中。</p>
              </div>
              <span className={`connection-badge ${relayConfigured ? 'is-ready' : ''}`}>
                {relayConfigured ? <CheckCircle2 size={15} /> : <Info size={15} />}
                {relayConfigured ? '已配置' : '未配置'}
              </span>
            </div>
            <div className="settings-fields">
              <label className="field">
                <span>
                  <Cloud size={15} /> Cloudflare Worker 地址
                </span>
                <input
                  type="url"
                  value={workerUrl}
                  onChange={(event) => setWorkerUrl(event.target.value)}
                  placeholder="https://english-reader-relay.你的子域.workers.dev"
                  autoComplete="off"
                  spellCheck={false}
                />
              </label>
              <label className="field">
                <span>
                  <KeyRound size={15} /> 访问口令（Access Passcode）
                </span>
                <div className="password-input">
                  <input
                    type={showPasscode ? 'text' : 'password'}
                    value={passcode}
                    onChange={(event) => setPasscode(event.target.value)}
                    placeholder="在 Worker 中设置的本人访问口令"
                    autoComplete="off"
                    spellCheck={false}
                  />
                  <button
                    type="button"
                    className="icon-button"
                    onClick={() => setShowPasscode((value) => !value)}
                    aria-label={showPasscode ? '隐藏口令' : '显示口令'}
                  >
                    {showPasscode ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </label>
            </div>
            {relayError && <div className="inline-alert">{relayError}</div>}
            <div className="security-note">
              <ShieldCheck size={18} />
              <p>
                访问口令只保存在这台设备的浏览器存储，不会进入导出备份或公开仓库。请不要把
                DeepSeek API Key 粘贴到这个页面；它只能作为 Cloudflare Secret 保存。
              </p>
            </div>
            <div className="settings-card__actions">
              <button
                type="button"
                className="button button--primary"
                disabled={savingRelay}
                onClick={() => void saveRelay()}
              >
                <Save size={17} /> 保存翻译服务设置
              </button>
            </div>
          </section>

          <section id="speech" className="settings-card">
            <div className="settings-card__heading">
              <span className="settings-icon settings-icon--amber">
                <Volume2 size={21} />
              </span>
              <div>
                <h2>系统英语朗读</h2>
                <p>使用设备自带英语语音，不上传文章，也没有额外语音服务费用。</p>
              </div>
            </div>
            <div className="settings-fields">
              <label className="field">
                <span>英语语音</span>
                <select
                  value={settings.voiceURI}
                  onChange={(event) => void updateSettings({ voiceURI: event.target.value })}
                >
                  <option value="">自动选择系统英语语音</option>
                  {voices.map((voice) => (
                    <option key={voice.voiceURI} value={voice.voiceURI}>
                      {voice.name} · {voice.lang}
                    </option>
                  ))}
                </select>
                {!voices.length && (
                  <small>系统语音列表尚未加载。首次播放或重新打开 Safari 后通常会出现。</small>
                )}
              </label>
              <label className="field rate-field">
                <span>
                  <Gauge size={15} /> 默认语速 · {settings.speechRate.toFixed(2).replace(/0$/, '')}×
                </span>
                <input
                  type="range"
                  min="0.5"
                  max="2"
                  step="0.05"
                  value={settings.speechRate}
                  onChange={(event) =>
                    void updateSettings({ speechRate: Number(event.target.value) })
                  }
                />
                <div className="range-labels">
                  <span>0.5× 慢速</span>
                  <span>0.9× 推荐</span>
                  <span>2.0× 快速</span>
                </div>
              </label>
            </div>
            <div className="settings-card__actions">
              <button type="button" className="button button--soft" onClick={testVoice}>
                <Volume2 size={17} /> 试听当前语音
              </button>
            </div>
          </section>

          <section id="display" className="settings-card">
            <div className="settings-card__heading">
              <span className="settings-icon settings-icon--violet">
                <MonitorDown size={21} />
              </span>
              <div>
                <h2>阅读显示</h2>
                <p>新打开的文章会沿用这里选择的语言模式，也可以在阅读页随时切换。</p>
              </div>
            </div>
            <div className="display-mode-options">
              {(
                [
                  ['original', '原文', '只看英文，适合沉浸阅读'],
                  ['bilingual', '双语', '每段原文下显示对应参考译文'],
                  ['translation', '译文', '只显示中文译文，仍可切换回原文']
                ] as Array<[DisplayMode, string, string]>
              ).map(([value, label, description]) => (
                <button
                  type="button"
                  key={value}
                  className={settings.displayMode === value ? 'is-active' : ''}
                  onClick={() => void updateSettings({ displayMode: value })}
                >
                  <strong>{label}</strong>
                  <span>{description}</span>
                </button>
              ))}
            </div>
          </section>

          <section id="backup" className="settings-card">
            <div className="settings-card__heading">
              <span className="settings-icon settings-icon--green">
                <HardDrive size={21} />
              </span>
              <div>
                <h2>完整备份与恢复</h2>
                <p>导出版本化 JSON，包含文章、进度、收藏、生词、笔记、圈画标注和译文缓存。</p>
              </div>
              <span className="data-size-badge">
                {storageUsage ? `本机约 ${storageUsage}` : `${importedArticles.length} 篇个人导入`}
              </span>
            </div>
            <div className="data-summary-grid">
              <div>
                <strong>{favoriteIds.size}</strong>
                <span>收藏</span>
              </div>
              <div>
                <strong>{vocabulary.length}</strong>
                <span>生词</span>
              </div>
              <div>
                <strong>{notes.length}</strong>
                <span>笔记</span>
              </div>
              <div>
                <strong>{annotationCount}</strong>
                <span>圈画标注</span>
              </div>
              <div>
                <strong>{importedArticles.length}</strong>
                <span>个人导入</span>
              </div>
            </div>
            <div className="backup-actions">
              <button type="button" className="button button--primary" onClick={() => void exportBackup()}>
                <Download size={17} /> 导出 JSON 备份
              </button>
              <button
                type="button"
                className="button button--soft"
                onClick={() => importInputRef.current?.click()}
              >
                <Upload size={17} /> 选择备份并恢复
              </button>
              <input
                ref={importInputRef}
                type="file"
                accept="application/json,.json"
                hidden
                onChange={(event) => void importBackup(event)}
              />
            </div>
            {importError && <div className="inline-alert">{importError}</div>}
            <div className="security-note security-note--neutral">
              <Info size={18} />
              <p>
                导入会先校验版本和字段，再由你确认整份替换。为保护隐私，备份不包含 Worker 地址与访问口令；换设备后需要重新填写。
              </p>
            </div>
          </section>

          <section id="install" className="settings-card">
            <div className="settings-card__heading">
              <span className="settings-icon">
                <MonitorDown size={21} />
              </span>
              <div>
                <h2>安装到 iPad 与离线使用</h2>
                <p>安装为 PWA 后可以像 App 一样从主屏幕独立窗口打开。</p>
              </div>
              <span className={`connection-badge ${online ? 'is-ready' : ''}`}>
                {online ? <Wifi size={15} /> : <WifiOff size={15} />}
                {online ? '当前在线' : '当前离线'}
              </span>
            </div>
            <div className="install-steps">
              <div>
                <span>iPad / iPhone · Safari</span>
                <p>打开本站 → 点“分享” → 选择“添加到主屏幕” → 确认添加。</p>
              </div>
              <div>
                <span>Mac · Safari / Chrome / Edge</span>
                <p>在地址栏或浏览器菜单中选择“安装应用”；macOS Sonoma 及以上 Safari 也可从“文件 → 添加到程序坞”。</p>
              </div>
              <div>
                <span>离线能力</span>
                <p>文章库、离线词典、系统朗读、已保存译文与个人笔记在断网后仍可用。新翻译和 AI 语境释义需要联网。</p>
              </div>
            </div>
            <div className="settings-card__actions">
              <button type="button" className="button button--primary" onClick={() => void installApp()}>
                <Download size={17} />
                {installPrompt ? '立即安装应用' : '查看安装提示'}
              </button>
              {persisted !== null && (
                <span className="persist-status">
                  {persisted ? <CheckCircle2 size={16} /> : <Info size={16} />}
                  {persisted ? '浏览器已授予持久存储' : '尚未授予持久存储，建议定期导出备份'}
                </span>
              )}
            </div>
          </section>

          <section id="privacy" className="settings-card">
            <div className="settings-card__heading">
              <span className="settings-icon settings-icon--green">
                <ShieldCheck size={21} />
              </span>
              <div>
                <h2>隐私、版权与内容来源</h2>
                <p>无账号、无广告、无阅读行为追踪；只有你主动点击“生成译文”或 AI 释义时，相应文本才会发送到你的 Worker。</p>
              </div>
            </div>
            <div className="source-table">
              {sources.map((source) => (
                <article key={source.id}>
                  <span className="source-avatar">{source.name.charAt(0)}</span>
                  <div>
                    <h3>
                      {source.name} <small>{source.count} 篇</small>
                    </h3>
                    <p className="source-table__classification">
                      {SOURCE_TYPE_META[getSourceType(source)].label}
                      {getSourceRegion(source)
                        ? ` · ${SOURCE_REGION_META[getSourceRegion(source)!].label}`
                        : ''}
                    </p>
                    <p>{source.rights}</p>
                  </div>
                </article>
              ))}
            </div>
            <p className="settings-footnote">
              离线词典来自 MIT 许可的 ECDICT；完整许可位于应用目录 data/dictionary-license.txt。
              应用版本 0.1.0 · 数据格式 v1。
            </p>
          </section>
        </div>
      </div>
    </div>
  )
}
