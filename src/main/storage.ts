import fs from 'node:fs'
import path from 'node:path'
import { dailyExcelFileName, dayFolderName } from '@shared/excel-utils'
import { normalizeProjectName } from '@shared/name-utils'
import { VIDEO_OUTPUT_PARTS } from '@shared/constants'
import { getDataRoot } from './paths'
import { getDb } from './db'
import { logger } from './services/logger'

/** <nơi lưu>/output/video */
export function videoRoot(): string {
  return path.join(getDataRoot(), ...VIDEO_OUTPUT_PARTS)
}

/** <nơi lưu>/output/video/08-12-2026 */
export function dayDirFor(timestamp: number | Date): string {
  const date = timestamp instanceof Date ? timestamp : new Date(timestamp)
  return path.join(videoRoot(), dayFolderName(date))
}

/** Đường dẫn tuyệt đối của một dự án đã lưu (rel_dir tương đối với nơi lưu). */
export function projectDirFromRel(relDir: string): string {
  return path.join(getDataRoot(), relDir)
}

/** Tên thư mục an toàn trên Windows, giữ nguyên tiếng Việt có dấu. */
export function safeFolderName(raw: string): string {
  const cleaned = normalizeProjectName(raw)
    .replace(/[. ]+$/g, '')
    .trim()
  return cleaned || 'du-an'
}

function readJsonId(dir: string): string | null {
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(dir, 'project.json'), 'utf8')) as { id?: unknown }
    return typeof raw.id === 'string' ? raw.id : null
  } catch {
    return null
  }
}

/** Chọn thư mục trống hoặc thư mục đã thuộc đúng dự án; tránh trùng tên. */
export function pickProjectFolder(dayDir: string, baseName: string, projectId: string): string {
  const base = safeFolderName(baseName)
  let candidate = path.join(dayDir, base)
  if (!fs.existsSync(candidate) || readJsonId(candidate) === projectId) return candidate
  for (let index = 2; index < 1000; index += 1) {
    candidate = path.join(dayDir, `${base} (${index})`)
    if (!fs.existsSync(candidate) || readJsonId(candidate) === projectId) return candidate
  }
  return path.join(dayDir, `${base} (${Date.now()})`)
}

function moveDir(source: string, target: string): void {
  fs.mkdirSync(path.dirname(target), { recursive: true })
  try {
    fs.renameSync(source, target)
  } catch {
    fs.cpSync(source, target, { recursive: true })
    fs.rmSync(source, { recursive: true, force: true })
  }
}

interface ProjectLayoutRow {
  id: string
  name: string
  slug: string
  created_at: number
  rel_dir: string | null
  day_key: string | null
  excel_file: string | null
}

/**
 * Gộp các dự án cũ ở <nơi lưu>/DuAn/<slug> vào cấu trúc mới
 * <nơi lưu>/output/video/<ngày>/<tên dự án> và chuyển Excel theo ngày.
 * Chạy một lần sau khi mở cơ sở dữ liệu, an toàn khi chạy lặp lại.
 */
export function migrateProjectFolders(): void {
  const db = getDb()
  const rows = db.all<ProjectLayoutRow>(
    'SELECT id, name, slug, created_at, rel_dir, day_key, excel_file FROM projects'
  )
  const excelMoves = buildExcelMoveMap()

  for (const row of rows) {
    const dayKey = row.day_key && /^\d{2}-\d{2}-\d{4}$/.test(row.day_key)
      ? row.day_key
      : dayFolderName(new Date(row.created_at))
    const existing = row.rel_dir ? path.join(getDataRoot(), row.rel_dir) : null
    if (existing && fs.existsSync(existing)) {
      if (row.day_key !== dayKey) {
        db.run('UPDATE projects SET day_key = ? WHERE id = ?', dayKey, row.id)
      }
      continue
    }

    const legacy = path.join(getDataRoot(), 'DuAn', row.slug)
    const dayDir = path.join(videoRoot(), dayKey)
    const target = pickProjectFolder(dayDir, row.name, row.id)
    try {
      if (fs.existsSync(legacy) && path.resolve(legacy) !== path.resolve(target)) {
        moveDir(legacy, target)
      } else {
        fs.mkdirSync(target, { recursive: true })
      }
    } catch (error) {
      logger.warn('storage', 'Không di chuyển được thư mục dự án', { slug: row.slug, error: String(error) })
      continue
    }
    const relDir = path.relative(getDataRoot(), target)
    let excelFile = row.excel_file
    if (excelFile) {
      const moved = excelMoves.get(excelFile.replace(/\//g, '\\'))
      if (moved) excelFile = moved
    }
    db.run(
      'UPDATE projects SET rel_dir = ?, day_key = ?, excel_file = ? WHERE id = ?',
      relDir,
      dayKey,
      excelFile,
      row.id
    )
  }

  const legacyExcelDir = path.join(getDataRoot(), 'Excel')
  if (fs.existsSync(legacyExcelDir) && fs.readdirSync(legacyExcelDir).length === 0) {
    try {
      fs.rmdirSync(legacyExcelDir)
    } catch {
      // bỏ qua nếu không xoá được
    }
  }
}

/**
 * Chuyển <nơi lưu>/Excel/20261107.xlsx thành
 * <nơi lưu>/output/video/07-11-2026/foodclip - 07-11-2026.xlsx.
 * Trả về bản đồ tên cũ -> đường dẫn tương đối mới.
 */
function buildExcelMoveMap(): Map<string, string> {
  const map = new Map<string, string>()
  const legacyDir = path.join(getDataRoot(), 'Excel')
  if (!fs.existsSync(legacyDir)) return map
  for (const name of fs.readdirSync(legacyDir)) {
    if (!/\.xlsx$/i.test(name) || name.startsWith('~$')) continue
    const match = /^(\d{4})(\d{2})(\d{2})\.xlsx$/i.exec(name)
    if (!match) continue
    const [, year, month, day] = match
    const dayKey = `${day}-${month}-${year}`
    const dayDir = path.join(videoRoot(), dayKey)
    const newName = dailyExcelFileName(new Date(Number(year), Number(month) - 1, Number(day)))
    const target = path.join(dayDir, newName)
    try {
      fs.mkdirSync(dayDir, { recursive: true })
      if (!fs.existsSync(target)) {
        fs.renameSync(path.join(legacyDir, name), target)
      }
    } catch (error) {
      logger.warn('storage', 'Không chuyển được file Excel cũ', { name, error: String(error) })
      continue
    }
    map.set(`Excel\\${name}`, path.relative(getDataRoot(), target))
  }
  return map
}

/** Excel của một dự án: đặt cùng thư mục ngày với dự án. */
export function excelPathForProject(relDir: string, createdAt: number): string {
  const date = new Date(createdAt)
  const dayDir = path.join(videoRoot(), dayFolderName(date))
  return path.join(dayDir, dailyExcelFileName(date))
}
