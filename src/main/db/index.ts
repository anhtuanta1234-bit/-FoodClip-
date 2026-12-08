import path from 'node:path'
import fs from 'node:fs'
import { Database } from './database'
import { COLUMN_MIGRATIONS, SCHEMA_SQL, SCHEMA_VERSION } from './schema'
import { DEFAULT_SKILLS } from '@shared/constants'

let db: Database | null = null

export function getDb(): Database {
  if (!db) throw new Error('Cơ sở dữ liệu chưa được mở')
  return db
}

export function openDatabase(dataRoot: string, resourcesDir: string): Database {
  const dbFile = path.join(dataRoot, 'DuLieuApp', 'foodtool.db')
  fs.mkdirSync(path.dirname(dbFile), { recursive: true })
  db = new Database(dbFile)
  db.exec(SCHEMA_SQL)
  applyColumnMigrations(db)
  db.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`)
  resetInterruptedJobs(db)
  seedSkills(db, resourcesDir)
  return db
}

function applyColumnMigrations(database: Database): void {
  for (const migration of COLUMN_MIGRATIONS) {
    const columns = database.all<{ name: string }>(`PRAGMA table_info(${migration.table})`)
    if (columns.some((column) => column.name === migration.column)) continue
    database.exec(migration.ddl)
  }
}

export function closeDatabase(): void {
  if (db) {
    db.close()
    db = null
  }
}

function resetInterruptedJobs(database: Database): void {
  // Việc đang chạy dở khi tắt app được đưa về "chờ" để chạy lại an toàn.
  database.run(`UPDATE jobs SET status = 'cho' WHERE status IN ('dang_chay', 'xep_hang')`)
}

function seedSkills(database: Database, resourcesDir: string): void {
  const count = database.get<{ n: number }>('SELECT COUNT(*) AS n FROM skills')
  if (count && count.n > 0) return
  const now = Date.now()
  const dir = path.join(resourcesDir, 'kynang-mac-dinh')
  for (const skill of DEFAULT_SKILLS) {
    let body: string
    try {
      body = fs.readFileSync(path.join(dir, skill.file), 'utf8')
    } catch {
      body = `# ${skill.name}\n\nNội dung mặc định chưa được cài. Bạn có thể dán nội dung kỹ năng vào đây.`
    }
    database.run(
      `INSERT INTO skills (id, name, group_name, gem_url, account_id, start_command, body_md, version, gem_status, updated_at)
       VALUES (?, ?, ?, NULL, NULL, ?, ?, 1, 'unknown', ?)`,
      skill.id,
      skill.name,
      skill.group,
      'bắt đầu phân tích',
      body,
      now
    )
    database.run(
      `INSERT INTO skill_versions (skill_id, version, body_md, created_at) VALUES (?, 1, ?, ?)`,
      skill.id,
      body,
      now
    )
  }
}
