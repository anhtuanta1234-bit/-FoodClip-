import { DatabaseSync } from 'node:sqlite'

export type SqlValue = string | number | bigint | null | Uint8Array

function normalizeParam(value: unknown): SqlValue {
  if (value === undefined || value === null) return null
  if (typeof value === 'boolean') return value ? 1 : 0
  return value as SqlValue
}

/**
 * Thin synchronous SQLite wrapper used by the main process.
 * Uses the SQLite engine bundled with Electron's Node runtime (node:sqlite),
 * so there is no native module to rebuild for every Electron upgrade.
 */
export class Database {
  private readonly db: DatabaseSync

  constructor(file: string) {
    this.db = new DatabaseSync(file)
    this.db.exec('PRAGMA journal_mode = WAL')
    this.db.exec('PRAGMA foreign_keys = ON')
    this.db.exec('PRAGMA synchronous = NORMAL')
    this.db.exec('PRAGMA busy_timeout = 5000')
  }

  exec(sql: string): void {
    this.db.exec(sql)
  }

  run(sql: string, ...params: unknown[]): { changes: number; lastInsertRowid: number } {
    const result = this.db.prepare(sql).run(...params.map(normalizeParam))
    return {
      changes: Number(result.changes ?? 0),
      lastInsertRowid: Number(result.lastInsertRowid ?? 0)
    }
  }

  get<T>(sql: string, ...params: unknown[]): T | null {
    const row = this.db.prepare(sql).get(...params.map(normalizeParam))
    return row ? (row as T) : null
  }

  all<T>(sql: string, ...params: unknown[]): T[] {
    return this.db.prepare(sql).all(...params.map(normalizeParam)) as T[]
  }

  transaction<T>(fn: () => T): T {
    this.db.exec('BEGIN IMMEDIATE')
    try {
      const result = fn()
      this.db.exec('COMMIT')
      return result
    } catch (error) {
      try {
        this.db.exec('ROLLBACK')
      } catch {
        // ignore rollback failures
      }
      throw error
    }
  }

  close(): void {
    try {
      this.db.close()
    } catch {
      // already closed
    }
  }
}
