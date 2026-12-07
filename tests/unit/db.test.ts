import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Database } from '@main/db/database'
import { SCHEMA_SQL } from '@main/db/schema'

let dir: string
let db: Database

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'foodtool-db-'))
  db = new Database(path.join(dir, 'test.db'))
  db.exec(SCHEMA_SQL)
})

afterEach(() => {
  db.close()
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
})

function insertProject(id = 'p1', name = 'Bánh tráng trộn'): void {
  const now = 1_700_000_000_000
  db.run(
    `INSERT INTO projects (id, name, slug, created_at, updated_at) VALUES (?, ?, ?, ?, ?)`,
    id,
    name,
    `${id}-slug`,
    now,
    now
  )
}

describe('cơ sở dữ liệu', () => {
  it('bật WAL và khoá ngoại', () => {
    expect(db.get<{ journal_mode: string }>('PRAGMA journal_mode')?.journal_mode).toBe('wal')
    expect(db.get<{ foreign_keys: number }>('PRAGMA foreign_keys')?.foreign_keys).toBe(1)
  })

  it('thêm và đọc dự án, chuẩn hoá boolean', () => {
    insertProject()
    const row = db.get<{ name: string; step_current: number; order_locked: number }>(
      'SELECT name, step_current, order_locked FROM projects WHERE id = ?',
      'p1'
    )
    expect(row?.name).toBe('Bánh tráng trộn')
    expect(row?.step_current).toBe(1)
    expect(row?.order_locked).toBe(0)

    db.run('UPDATE projects SET order_locked = ? WHERE id = ?', true, 'p1')
    expect(db.get<{ order_locked: number }>('SELECT order_locked FROM projects WHERE id = ?', 'p1')?.order_locked).toBe(1)
  })

  it('tự cập nhật updated_at khi sửa dự án', () => {
    insertProject()
    const before = db.get<{ updated_at: number }>('SELECT updated_at FROM projects WHERE id = ?', 'p1')!.updated_at
    db.run('UPDATE projects SET name = ? WHERE id = ?', 'Bánh tráng mới', 'p1')
    const after = db.get<{ updated_at: number }>('SELECT updated_at FROM projects WHERE id = ?', 'p1')!.updated_at
    expect(after).toBeGreaterThan(before)
  })

  it('xoá dự án kéo theo cảnh và tài nguyên', () => {
    insertProject()
    db.run('INSERT INTO scenes (id, project_id, idx) VALUES (?, ?, ?)', 's1', 'p1', 0)
    db.run(
      'INSERT INTO assets (id, scene_id, kind, version, path, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      'a1',
      's1',
      'image',
      1,
      'x.png',
      Date.now()
    )
    db.run('DELETE FROM projects WHERE id = ?', 'p1')
    expect(db.all('SELECT id FROM scenes')).toHaveLength(0)
    expect(db.all('SELECT id FROM assets')).toHaveLength(0)
  })

  it('từ chối cảnh trỏ tới dự án không tồn tại', () => {
    expect(() => db.run('INSERT INTO scenes (id, project_id, idx) VALUES (?, ?, ?)', 's1', 'missing', 0)).toThrow()
  })

  it('chạy giao dịch và hoàn tác khi lỗi', () => {
    db.transaction(() => {
      insertProject('p2', 'Dự án hai')
    })
    expect(db.all('SELECT id FROM projects')).toHaveLength(1)

    expect(() =>
      db.transaction(() => {
        insertProject('p3', 'Dự án ba')
        throw new Error('hỏng giữa chừng')
      })
    ).toThrow('hỏng giữa chừng')
    expect(db.all('SELECT id FROM projects')).toHaveLength(1)
  })

  it('lưu cài đặt dạng JSON và đọc lại', () => {
    db.run('INSERT INTO settings (key, value_json) VALUES (?, ?)', 'theme', JSON.stringify({ mode: 'dark' }))
    const row = db.get<{ value_json: string }>('SELECT value_json FROM settings WHERE key = ?', 'theme')
    expect(JSON.parse(row!.value_json)).toEqual({ mode: 'dark' })
  })
})
