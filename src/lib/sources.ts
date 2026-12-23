import type {
  ArticleSource,
  SourceRegion,
  SourceType
} from '../types'

export const SOURCE_TYPE_META: Record<
  SourceType,
  { label: string; short: string; description: string }
> = {
  official: {
    label: '官方机构',
    short: '官方',
    description: '政府、国际组织或公共科研机构的官方信息，对其自身事务最权威。'
  },
  news: {
    label: '新闻媒体',
    short: '媒体',
    description: '有独立编辑团队的新闻机构，适合跟进时事，重要事件宜交叉核对。'
  },
  analysis: {
    label: '学术分析',
    short: '分析',
    description: '由高校或研究机构作者撰写，侧重背景与解释，不等同于即时快讯。'
  },
  aggregator: {
    label: '资讯聚合',
    short: '聚合',
    description: '汇总或改写研究机构、期刊和媒体的内容，宜继续查阅原始来源。'
  },
  learning: {
    label: '语言学习',
    short: '学习',
    description: '面向英语学习者的媒体内容，语言经过控制，事实仍应以原报道核对。'
  },
  personal: {
    label: '个人导入',
    short: '个人',
    description: '用户保存在当前设备的私人阅读内容。'
  }
}

export const SOURCE_REGION_META: Record<
  SourceRegion,
  { label: string; short: string }
> = {
  global: { label: '全球与国际组织', short: '全球' },
  europe: { label: '欧洲', short: '欧洲' },
  'north-america': { label: '北美', short: '北美' },
  'middle-east': { label: '中东', short: '中东' },
  'asia-pacific': { label: '亚太', short: '亚太' },
  africa: { label: '非洲', short: '非洲' },
  'south-america': { label: '拉丁美洲', short: '拉美' }
}

const SOURCE_CLASSIFICATION: Record<
  string,
  { sourceType: SourceType; region?: SourceRegion }
> = {
  guardian: { sourceType: 'news', region: 'europe' },
  'the-conversation': { sourceType: 'analysis', region: 'global' },
  'science-daily': { sourceType: 'aggregator', region: 'north-america' },
  'un-news': { sourceType: 'official', region: 'global' },
  'voa-learning-english': { sourceType: 'learning', region: 'north-america' },
  nasa: { sourceType: 'official', region: 'north-america' },
  npr: { sourceType: 'news', region: 'north-america' },
  bbc: { sourceType: 'news', region: 'europe' },
  'al-jazeera': { sourceType: 'news', region: 'middle-east' },
  dw: { sourceType: 'news', region: 'europe' },
  'france-24': { sourceType: 'news', region: 'europe' },
  cbc: { sourceType: 'news', region: 'north-america' },
  'nhk-world': { sourceType: 'news', region: 'asia-pacific' },
  'personal-import': { sourceType: 'personal' }
}

export function getSourceType(
  source: Pick<ArticleSource, 'id' | 'sourceType'>
): SourceType {
  return (
    source.sourceType ??
    SOURCE_CLASSIFICATION[source.id]?.sourceType ??
    'personal'
  )
}

export function getSourceRegion(
  source: Pick<ArticleSource, 'id' | 'region'>
): SourceRegion | null {
  return source.region ?? SOURCE_CLASSIFICATION[source.id]?.region ?? null
}
