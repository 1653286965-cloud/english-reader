import { describe, expect, it } from 'vitest'
import {
  BACKUP_SCHEMA_VERSION,
  createEmptyBackup,
  validateBackup
} from './backup'

describe('versioned backups', () => {
  it('accepts a complete current backup including reading annotations', () => {
    const backup = createEmptyBackup('2026-12-22T08:00:00.000Z')

    expect(backup.schemaVersion).toBe(3)
    expect(backup.schemaVersion).toBe(BACKUP_SCHEMA_VERSION)
    expect(backup.data.annotations).toEqual([])
    expect(backup.data.grammarAnalyses).toEqual([])
    expect(validateBackup(backup)).toEqual({ ok: true, backup })
  })

  it('migrates an older v1 backup by adding an empty annotation collection', () => {
    const legacy = createEmptyBackup('2026-12-20T08:00:00.000Z') as unknown as {
      schemaVersion: number
      data: Record<string, unknown>
    }
    legacy.schemaVersion = 1
    delete legacy.data.annotations

    expect(validateBackup(legacy)).toMatchObject({
      ok: true,
      backup: {
        schemaVersion: 3,
        data: { annotations: [], grammarAnalyses: [] }
      }
    })
  })

  it('migrates a v2 backup by adding an empty grammar cache', () => {
    const legacy = createEmptyBackup('2026-12-22T08:00:00.000Z') as unknown as {
      schemaVersion: number
      data: Record<string, unknown>
    }
    legacy.schemaVersion = 2
    delete legacy.data.grammarAnalyses
    expect(validateBackup(legacy)).toMatchObject({
      ok: true,
      backup: {
        schemaVersion: 3,
        data: { grammarAnalyses: [] }
      }
    })
  })

  it('rejects a backup from an unsupported schema version', () => {
    const backup = {
      ...createEmptyBackup(),
      schemaVersion: 99
    }

    expect(validateBackup(backup)).toMatchObject({
      ok: false,
      error: expect.stringContaining('版本')
    })
  })

  it('rejects malformed notes without partially accepting the file', () => {
    const backup = createEmptyBackup()
    backup.data.notes.push({
      id: '',
      articleId: 'a1',
      anchor: {
        paragraphIndex: -1,
        quote: ''
      },
      text: '',
      createdAt: '',
      updatedAt: ''
    })

    expect(validateBackup(backup)).toMatchObject({
      ok: false,
      error: expect.stringContaining('笔记')
    })
  })

  it('never includes private relay credentials in an exported backup', () => {
    const backup = createEmptyBackup()
    const serialized = JSON.stringify(backup)

    expect(serialized).not.toMatch(/passcode|accessPasscode|apiKey|deepseek/i)
  })

  it('rejects malformed annotation coordinates or empty sticky text', () => {
    const backup = createEmptyBackup()
    backup.data.annotations.push({
      id: 'bad-annotation',
      articleId: 'a1',
      paragraphIndex: 0,
      type: 'sticky',
      x: 1.5,
      y: 0.4,
      color: 'amber',
      text: '',
      createdAt: '2026-12-22T08:00:00.000Z',
      updatedAt: '2026-12-22T08:00:00.000Z'
    })

    expect(validateBackup(backup)).toMatchObject({
      ok: false,
      error: expect.stringContaining('圈画标注')
    })
  })

  it('accepts article-wide pencil points anchored to different paragraphs', () => {
    const backup = createEmptyBackup()
    backup.data.annotations.push({
      id: 'article-stroke',
      articleId: 'a1',
      paragraphIndex: 0,
      type: 'stroke',
      tool: 'pen',
      color: 'blue',
      coordinateSpace: 'article',
      width: 6.5,
      points: [
        { x: 0.82, y: 0.76, anchorIndex: 0 },
        { x: -0.08, y: 1.24, anchorIndex: 0 },
        { x: 0.18, y: 0.78, anchorIndex: 1 }
      ],
      createdAt: '2026-12-23T08:00:00.000Z',
      updatedAt: '2026-12-23T08:00:00.000Z'
    })

    expect(validateBackup(backup)).toEqual({ ok: true, backup })
  })

  it('rejects an unknown stroke coordinate space', () => {
    const backup = createEmptyBackup()
    backup.data.annotations.push({
      id: 'bad-space',
      articleId: 'a1',
      paragraphIndex: 0,
      type: 'stroke',
      tool: 'pen',
      color: 'blue',
      coordinateSpace: 'page' as 'article',
      points: [
        { x: 0.1, y: 0.1 },
        { x: 0.2, y: 0.2 }
      ],
      createdAt: '2026-12-23T08:00:00.000Z',
      updatedAt: '2026-12-23T08:00:00.000Z'
    })

    expect(validateBackup(backup)).toMatchObject({
      ok: false,
      error: expect.stringContaining('圈画笔迹')
    })
  })

  it('round-trips a validated grammar analysis cache', () => {
    const backup = createEmptyBackup()
    backup.data.grammarAnalyses.push({
      cacheKey: 'grammar:grammar-zh-v1:abc',
      articleId: 'a1',
      sentence: 'Russia attacked Ukraine.',
      contextHash: 'abc',
      styleVersion: 'grammar-zh-v1',
      model: 'deepseek-flash',
      createdAt: '2026-12-25T04:00:00.000Z',
      analysis: {
        gistZh: '俄罗斯袭击了乌克兰。',
        skeleton: [
          { label: '主语', text: 'Russia' },
          { label: '谓语', text: 'attacked' },
          { label: '宾语', text: 'Ukraine' }
        ],
        segments: [
          { text: 'Russia', role: 'core', function: '主语' },
          { text: ' attacked Ukraine.', role: 'core', function: '谓语和宾语' }
        ],
        notes: [],
        ambiguities: []
      }
    })
    expect(validateBackup(backup)).toEqual({ ok: true, backup })
  })

  it('rejects grammar cache whose segments rewrite the source sentence', () => {
    const backup = createEmptyBackup()
    backup.data.grammarAnalyses.push({
      cacheKey: 'grammar:bad',
      articleId: 'a1',
      sentence: 'Russia attacked Ukraine.',
      contextHash: 'abc',
      styleVersion: 'grammar-zh-v1',
      model: 'deepseek-flash',
      createdAt: '2026-12-25T04:00:00.000Z',
      analysis: {
        gistZh: '俄罗斯袭击乌克兰。',
        skeleton: [{ label: '主语', text: 'Russia' }],
        segments: [
          { text: 'Russia', role: 'core', function: '主语' },
          { text: ' attacked Kyiv.', role: 'core', function: '谓语' }
        ],
        notes: [],
        ambiguities: []
      }
    })
    expect(validateBackup(backup)).toMatchObject({
      ok: false,
      error: expect.stringContaining('语法解析')
    })
  })
})
