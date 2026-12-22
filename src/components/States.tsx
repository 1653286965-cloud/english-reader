import { AlertTriangle, LoaderCircle } from 'lucide-react'
import type { ReactNode } from 'react'

export function LoadingState({ label = '正在准备内容…' }: { label?: string }) {
  return (
    <div className="state-panel state-panel--loading" role="status">
      <LoaderCircle className="spin" size={28} />
      <p>{label}</p>
    </div>
  )
}

export function ErrorState({
  title = '内容暂时没有加载成功',
  message,
  action
}: {
  title?: string
  message: string
  action?: ReactNode
}) {
  return (
    <div className="state-panel state-panel--error" role="alert">
      <AlertTriangle size={28} />
      <h2>{title}</h2>
      <p>{message}</p>
      {action}
    </div>
  )
}

export function EmptyState({
  icon,
  title,
  children,
  action
}: {
  icon: ReactNode
  title: string
  children: string
  action?: ReactNode
}) {
  return (
    <div className="empty-state">
      <div className="empty-state__icon">{icon}</div>
      <h2>{title}</h2>
      <p>{children}</p>
      {action}
    </div>
  )
}
