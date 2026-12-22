import type { LibraryFile } from '../types'

export async function loadCuratedLibrary(signal?: AbortSignal): Promise<LibraryFile> {
  const response = await fetch(`${import.meta.env.BASE_URL}data/library.json`, {
    signal,
    cache: 'no-cache'
  })
  if (!response.ok) {
    throw new Error(`内容库加载失败（HTTP ${response.status}）`)
  }
  const raw = (await response.json()) as Partial<LibraryFile>
  if (raw.schemaVersion !== 1 || !Array.isArray(raw.articles)) {
    throw new Error('内容库版本不受支持，请刷新应用。')
  }
  return {
    schemaVersion: 1,
    generatedAt: raw.generatedAt ?? new Date().toISOString(),
    articles: raw.articles
  }
}
