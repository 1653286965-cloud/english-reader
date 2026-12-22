import type { Topic } from '../types'

export const TOPIC_META: Record<Topic, { label: string; short: string }> = {
  world: { label: '国际与公共议题', short: '国际' },
  business: { label: '商业与经济', short: '商业' },
  technology: { label: '科技与创新', short: '科技' },
  science: { label: '科学与探索', short: '科学' },
  culture: { label: '文化与生活', short: '文化' },
  environment: { label: '环境与气候', short: '环境' },
  health: { label: '健康与医学', short: '健康' },
  education: { label: '教育与社会', short: '教育' }
}

export function formatDate(isoDate: string): string {
  const date = new Date(isoDate)
  if (Number.isNaN(date.getTime())) return ''
  return new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric',
    month: 'long',
    day: 'numeric'
  }).format(date)
}

export function formatShortDate(isoDate: string): string {
  const date = new Date(isoDate)
  if (Number.isNaN(date.getTime())) return ''
  return new Intl.DateTimeFormat('zh-CN', {
    month: 'short',
    day: 'numeric'
  }).format(date)
}

export function formatRelativeDate(isoDate: string, now = new Date()): string {
  const date = new Date(isoDate)
  const diffHours = Math.floor((now.getTime() - date.getTime()) / 3_600_000)
  if (diffHours < 1) return '刚刚更新'
  if (diffHours < 24) return `${diffHours} 小时前`
  const days = Math.floor(diffHours / 24)
  if (days <= 7) return `${days} 天前`
  return formatShortDate(isoDate)
}

export function todayLabel(now = new Date()): string {
  return new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    weekday: 'long'
  }).format(now)
}
