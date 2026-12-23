import {
  Bookmark,
  BookOpenText,
  Download,
  FilePlus2,
  House,
  NotebookPen,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  Sparkles
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { useApp } from '../context/AppContext'

const navigation = [
  { to: '/', label: '今日', icon: House, end: true },
  { to: '/library', label: '文章库', icon: BookOpenText },
  { to: '/favorites', label: '收藏', icon: Bookmark },
  { to: '/offline', label: '离线', icon: Download },
  { to: '/vocabulary', label: '生词', icon: Sparkles },
  { to: '/notes', label: '笔记', icon: NotebookPen },
  { to: '/import', label: '导入', icon: FilePlus2 },
  { to: '/settings', label: '设置', icon: Settings }
]

const SIDEBAR_STORAGE_KEY = 'english-reader:sidebar-collapsed'

function loadSidebarState(): boolean {
  try {
    return window.localStorage.getItem(SIDEBAR_STORAGE_KEY) === 'true'
  } catch {
    return false
  }
}

function Brand() {
  return (
    <NavLink to="/" className="brand" aria-label="外刊精读首页">
      <span className="brand__mark" aria-hidden="true">
        <span />
      </span>
      <span>
        <strong>外刊精读</strong>
        <small>ENGLISH READER</small>
      </span>
    </NavLink>
  )
}

export function AppLayout() {
  const { toastMessage } = useApp()
  const location = useLocation()
  const reading = location.pathname.startsWith('/read/')
  const [sidebarCollapsed, setSidebarCollapsed] = useState(loadSidebarState)

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' })
  }, [location.pathname])

  useEffect(() => {
    try {
      window.localStorage.setItem(
        SIDEBAR_STORAGE_KEY,
        String(sidebarCollapsed)
      )
    } catch {
      // Private browsing or storage policies may disable localStorage.
    }
  }, [sidebarCollapsed])

  return (
    <div
      className={`app-frame ${reading ? 'app-frame--reading' : ''} ${sidebarCollapsed ? 'app-frame--sidebar-collapsed' : ''}`}
    >
      <aside
        id="primary-sidebar"
        className="sidebar"
        aria-hidden={sidebarCollapsed}
        inert={sidebarCollapsed ? true : undefined}
      >
        <div className="sidebar__header">
          <Brand />
          <button
            type="button"
            className="sidebar__collapse"
            onClick={() => setSidebarCollapsed(true)}
            aria-label="收起左侧选择栏"
            aria-controls="primary-sidebar"
            aria-expanded="true"
            title="收起左侧选择栏"
          >
            <PanelLeftClose size={19} />
          </button>
        </div>
        <nav className="sidebar__nav" aria-label="主要导航">
          {navigation.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) => `sidebar__link ${isActive ? 'is-active' : ''}`}
            >
              <Icon size={20} />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>
        <div className="sidebar__note">
          <span className="local-dot" />
          <p>
            <strong>本地优先</strong>
            <br />
            笔记与进度只保存在这台设备
          </p>
        </div>
      </aside>

      {sidebarCollapsed && (
        <button
          type="button"
          className="sidebar-reveal"
          onClick={() => setSidebarCollapsed(false)}
          aria-label="显示左侧选择栏"
          aria-controls="primary-sidebar"
          aria-expanded="false"
          title="显示左侧选择栏"
        >
          <PanelLeftOpen size={20} />
        </button>
      )}

      <div className="mobile-topbar">
        <Brand />
        <span className="offline-ready">离线可用</span>
      </div>

      <main className="main-content">
        <Outlet />
      </main>

      {!reading && (
        <nav className="bottom-nav" aria-label="主要导航">
          {navigation.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) => `bottom-nav__link ${isActive ? 'is-active' : ''}`}
            >
              <Icon size={20} />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>
      )}

      <div className={`toast ${toastMessage ? 'is-visible' : ''}`} role="status" aria-live="polite">
        {toastMessage}
      </div>
    </div>
  )
}
