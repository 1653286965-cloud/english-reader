import { describe, expect, it } from 'vitest'
import {
  BACKUP_SCHEMA_VERSION,
  createEmptyBackup,
  validateBackup
} from './backup'

describe('versioned backups', () => {
  it('accepts a complete v1 backup', () => {
    const backup = createEmptyBackup('2026-12-22T08:00:00.000Z')

    expect(backup.schemaVersion).toBe(BACKUP_SCHEMA_VERSION)
    expect(validateBackup(backup)).toEqual({ ok: true, backup })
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
})
