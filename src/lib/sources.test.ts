import { describe, expect, it } from 'vitest'
import {
  getSourceRegion,
  getSourceType,
  SOURCE_REGION_META,
  SOURCE_TYPE_META
} from './sources'

describe('source classification', () => {
  it('recognizes sources saved before classification metadata existed', () => {
    expect(getSourceType({ id: 'un-news' })).toBe('official')
    expect(getSourceRegion({ id: 'un-news' })).toBe('global')
    expect(getSourceType({ id: 'the-conversation' })).toBe('analysis')
    expect(getSourceType({ id: 'science-daily' })).toBe('aggregator')
    expect(getSourceRegion({ id: 'bbc' })).toBe('europe')
  })

  it('prefers explicit metadata and keeps personal imports unclassified by region', () => {
    expect(
      getSourceType({ id: 'future-source', sourceType: 'official' })
    ).toBe('official')
    expect(
      getSourceRegion({ id: 'future-source', region: 'asia-pacific' })
    ).toBe('asia-pacific')
    expect(getSourceType({ id: 'personal-import' })).toBe('personal')
    expect(getSourceRegion({ id: 'personal-import' })).toBeNull()
  })

  it('provides labels for every source type and region shown in filters', () => {
    expect(SOURCE_TYPE_META.official.label).toBe('官方机构')
    expect(SOURCE_TYPE_META.news.label).toBe('新闻媒体')
    expect(SOURCE_REGION_META['middle-east'].label).toBe('中东')
    expect(SOURCE_REGION_META['asia-pacific'].label).toBe('亚太')
  })
})
