import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import type { CreateProjectInput, Project, ProjectOpenResult, ProjectSummary, Scene, StepStatus } from '@shared/types'
import { FoodToolError } from '@shared/errors'
import { ensureProjectFolders, getDataRoot } from '../paths'
import { writeJsonAtomic } from '../path-utils'
import { mediaUrlFor } from '../protocol'
import { assertInside, uniqueSlug, validateProjectName } from '@shared/paths-core'
import { getDb } from '../db'
import type { UpdateProjectMetaInput } from '@shared/types'

interface ProjectRow {
  id: string
  name: string
  slug: string
  step_current: number
  step_status: string
  order_locked: number
  product_name: string | null
  product_info: string | null
  caption: string | null
  hashtags: string | null
  source_url: string | null
  template_id: string | null
  excel_file: string | null
  excel_row: number | null
  exported_at: number | null
  created_at: number
  updated_at: number
}

interface SceneRow {
  id: string
  project_id: string
  idx: number
  t_start: number | null
  t_end: number | null
  thumb_path: string | null
  dup_of: string | null
  dup_count: number
  selected: number
  prompt_image: string | null
  prompt_image_edited: number
  prompt_video: string | null
  prompt_video_edited: number
}

function parseStepStatus(raw: string): StepStatus[] {
  try {
    const parsed = JSON.parse(raw) as unknown
    if (Array.isArray(parsed) && parsed.length === 7) {
      return parsed.map((value) => (value === 1 || value === 2 || value === 3 ? value : 0)) as StepStatus[]
    }
  } catch {
    // fall through
  }
  return [0, 0, 0, 0, 0, 0, 0]
}

function projectDir(slug: string): string {
  return path.join(getDataRoot(), 'DuAn', slug)
}

function findCover(slug: string): string | null {
  const dir = projectDir(slug)
  const candidates = [
    path.join(dir, '.thumbs', 'canh_01.webp'),
    path.join(dir, '02_canh', 'canh_01.png'),
    path.join(dir, '04_anh', 'canh_01_v1.png')
  ]
  return candidates.find((file) => fs.existsSync(file)) ?? null
}

function sceneCount(projectId: string): number {
  return getDb().get<{ n: number }>('SELECT COUNT(*) AS n FROM scenes WHERE project_id = ?', projectId)?.n ?? 0
}

function toSummary(row: ProjectRow): ProjectSummary {
  const cover = findCover(row.slug)
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    stepCurrent: row.step_current,
    stepStatus: parseStepStatus(row.step_status),
    orderLocked: Boolean(row.order_locked),
    coverPath: cover,
    coverUrl: mediaUrlFor(cover),
    folderPath: projectDir(row.slug),
    sceneCount: sceneCount(row.id),
    exportedAt: row.exported_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  }
}

function findSourceFile(slug: string): string | null {
  const dir = path.join(projectDir(slug), '01_nguon')
  if (!fs.existsSync(dir)) return null
  const files = fs.readdirSync(dir).filter((name) => name.toLowerCase().startsWith('source.'))
  const file = files[0]
  return file ? path.join(dir, file) : null
}

function toProject(row: ProjectRow): Project {
  const sourcePath = findSourceFile(row.slug)
  return {
    ...toSummary(row),
    productName: row.product_name,
    productInfo: row.product_info,
    caption: row.caption,
    hashtags: row.hashtags,
    sourceUrl: row.source_url,
    templateId: row.template_id,
    excelFile: row.excel_file,
    excelRow: row.excel_row,
    projectDir: projectDir(row.slug),
    sourcePath,
    sourceUrlMedia: mediaUrlFor(sourcePath)
  }
}

function toScene(row: SceneRow): Scene {
  return {
    id: row.id,
    projectId: row.project_id,
    idx: row.idx,
    tStart: row.t_start,
    tEnd: row.t_end,
    thumbPath: row.thumb_path,
    thumbUrl: mediaUrlFor(row.thumb_path),
    dupOf: row.dup_of,
    dupCount: row.dup_count,
    selected: Boolean(row.selected),
    promptImage: row.prompt_image,
    promptImageEdited: Boolean(row.prompt_image_edited),
    promptVideo: row.prompt_video,
    promptVideoEdited: Boolean(row.prompt_video_edited)
  }
}

export function listProjects(): ProjectSummary[] {
  const rows = getDb().all<ProjectRow>('SELECT * FROM projects ORDER BY updated_at DESC')
  return rows.map(toSummary)
}

export function getProjectById(id: string): Project {
  const row = getDb().get<ProjectRow>('SELECT * FROM projects WHERE id = ?', id)
  if (!row) throw new FoodToolError('UNKNOWN', { messageVi: 'Không tìm thấy dự án này' })
  return toProject(row)
}

export function createProject(input: CreateProjectInput): Project {
  const validation = validateProjectName(input.name ?? '')
  if (!validation.ok) {
    throw new FoodToolError('INVALID_NAME', {
      messageVi:
        validation.reason === 'reserved'
          ? 'Tên này không dùng được trên Windows. Hãy chọn tên khác.'
          : 'Tên dự án cần từ 3 đến 60 ký tự và không chứa \\ / : * ? " < > |'
    })
  }
  const db = getDb()
  const existing = db.all<{ slug: string }>('SELECT slug FROM projects')
  const slug = uniqueSlug(validation.value, existing.map((row) => row.slug))
  const duplicate = db.get<{ id: string }>('SELECT id FROM projects WHERE lower(name) = lower(?)', validation.value)
  if (duplicate) {
    throw new FoodToolError('DUPLICATE_NAME')
  }
  const id = randomUUID()
  const now = Date.now()
  const dir = projectDir(slug)
  fs.mkdirSync(dir, { recursive: true })
  ensureProjectFolders(dir)
  const row: ProjectRow = {
    id,
    name: validation.value,
    slug,
    step_current: 1,
    step_status: '[1,0,0,0,0,0,0]',
    order_locked: 0,
    product_name: input.productName ?? null,
    product_info: null,
    caption: null,
    hashtags: null,
    source_url: null,
    template_id: null,
    excel_file: null,
    excel_row: null,
    exported_at: null,
    created_at: now,
    updated_at: now
  }
  db.run(
    `INSERT INTO projects (id, name, slug, step_current, step_status, order_locked, product_name, created_at, updated_at)
     VALUES (?, ?, ?, 1, ?, 0, ?, ?, ?)`,
    row.id,
    row.name,
    row.slug,
    row.step_status,
    row.product_name,
    row.created_at,
    row.updated_at
  )
  writeJsonAtomic(path.join(dir, 'project.json'), projectJson(row))
  return toProject(row)
}

function projectJson(row: ProjectRow): Record<string, unknown> {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    stepCurrent: row.step_current,
    stepStatus: parseStepStatus(row.step_status),
    orderLocked: Boolean(row.order_locked),
    productName: row.product_name,
    productInfo: row.product_info,
    caption: row.caption,
    hashtags: row.hashtags,
    sourceUrl: row.source_url,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  }
}

export function openProject(id: string): ProjectOpenResult {
  const project = getProjectById(id)
  const scenes = getDb()
    .all<SceneRow>('SELECT * FROM scenes WHERE project_id = ? ORDER BY idx ASC', id)
    .map(toScene)
  return { project, scenes }
}

export function renameProject(id: string, name: string): Project {
  const validation = validateProjectName(name)
  if (!validation.ok) throw new FoodToolError('INVALID_NAME')
  const db = getDb()
  const current = db.get<ProjectRow>('SELECT * FROM projects WHERE id = ?', id)
  if (!current) throw new FoodToolError('UNKNOWN', { messageVi: 'Không tìm thấy dự án này' })
  const duplicate = db.get<{ id: string }>(
    'SELECT id FROM projects WHERE lower(name) = lower(?) AND id <> ?',
    validation.value,
    id
  )
  if (duplicate) throw new FoodToolError('DUPLICATE_NAME')
  db.run('UPDATE projects SET name = ?, updated_at = ? WHERE id = ?', validation.value, Date.now(), id)
  const updated = { ...current, name: validation.value, updated_at: Date.now() }
  writeJsonAtomic(path.join(projectDir(current.slug), 'project.json'), projectJson(updated))
  return toProject(updated)
}

export function setProjectStep(id: string, step: number, status?: StepStatus): Project {
  const db = getDb()
  const row = db.get<ProjectRow>('SELECT * FROM projects WHERE id = ?', id)
  if (!row) throw new FoodToolError('UNKNOWN', { messageVi: 'Không tìm thấy dự án này' })
  const statuses = parseStepStatus(row.step_status)
  if (status !== undefined) statuses[step - 1] = status
  const updated: ProjectRow = {
    ...row,
    step_current: step,
    step_status: JSON.stringify(statuses),
    updated_at: Date.now()
  }
  db.run('UPDATE projects SET step_current = ?, step_status = ?, updated_at = ? WHERE id = ?', step, updated.step_status, updated.updated_at, id)
  writeJsonAtomic(path.join(projectDir(row.slug), 'project.json'), projectJson(updated))
  return toProject(updated)
}

export function duplicateProject(id: string): Project {
  const source = getProjectById(id)
  const db = getDb()
  const existing = db.all<{ slug: string }>('SELECT slug FROM projects')
  const newName = `${source.name} (bản sao)`.slice(0, 60)
  const slug = uniqueSlug(newName, existing.map((row) => row.slug))
  const newId = randomUUID()
  const now = Date.now()
  const srcDir = projectDir(source.slug)
  const destDir = projectDir(slug)
  fs.cpSync(srcDir, destDir, { recursive: true })
  const newRow: ProjectRow = {
    id: newId,
    name: newName,
    slug,
    step_current: source.stepCurrent,
    step_status: JSON.stringify(source.stepStatus),
    order_locked: source.orderLocked ? 1 : 0,
    product_name: source.productName,
    product_info: source.productInfo,
    caption: source.caption,
    hashtags: source.hashtags,
    source_url: source.sourceUrl,
    template_id: source.templateId,
    excel_file: null,
    excel_row: null,
    exported_at: null,
    created_at: now,
    updated_at: now
  }
  db.run(
    `INSERT INTO projects (id, name, slug, step_current, step_status, order_locked, product_name, product_info, caption, hashtags, source_url, template_id, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    newRow.id,
    newRow.name,
    newRow.slug,
    newRow.step_current,
    newRow.step_status,
    newRow.order_locked,
    newRow.product_name,
    newRow.product_info,
    newRow.caption,
    newRow.hashtags,
    newRow.source_url,
    newRow.template_id,
    newRow.created_at,
    newRow.updated_at
  )
  writeJsonAtomic(path.join(destDir, 'project.json'), projectJson(newRow))
  return toProject(newRow)
}

export function removeProject(id: string): { name: string } {
  const row = getDb().get<ProjectRow>('SELECT * FROM projects WHERE id = ?', id)
  if (!row) throw new FoodToolError('UNKNOWN', { messageVi: 'Không tìm thấy dự án này' })
  const dir = assertInside(getDataRoot(), projectDir(row.slug), 'Thư mục dự án')
  getDb().run('DELETE FROM projects WHERE id = ?', id)
  try {
    fs.rmSync(dir, { recursive: true, force: true })
  } catch {
    // The DB row is gone; report the project as removed even if a file was locked.
  }
  return { name: row.name }
}

export function getProjectFolder(id: string): string {
  const row = getDb().get<ProjectRow>('SELECT * FROM projects WHERE id = ?', id)
  if (!row) throw new FoodToolError('UNKNOWN', { messageVi: 'Không tìm thấy dự án này' })
  return assertInside(getDataRoot(), projectDir(row.slug), 'Thư mục dự án')
}

export function updateProjectMeta(id: string, input: UpdateProjectMetaInput): Project {
  const db = getDb()
  const row = db.get<ProjectRow>('SELECT * FROM projects WHERE id = ?', id)
  if (!row) throw new FoodToolError('UNKNOWN', { messageVi: 'Không tìm thấy dự án này' })
  db.run(
    `UPDATE projects SET
      caption = ?,
      hashtags = ?,
      product_name = ?,
      product_info = ?,
      source_url = ?,
      updated_at = ?
     WHERE id = ?`,
    input.caption ?? null,
    input.hashtags ?? null,
    input.productName ?? null,
    input.productInfo ?? null,
    input.sourceUrl ?? null,
    Date.now(),
    id
  )
  const updated: ProjectRow = {
    ...row,
    caption: input.caption ?? null,
    hashtags: input.hashtags ?? null,
    product_name: input.productName ?? null,
    product_info: input.productInfo ?? null,
    source_url: input.sourceUrl ?? null,
    updated_at: Date.now()
  }
  writeJsonAtomic(path.join(projectDir(row.slug), 'project.json'), projectJson(updated))
  return toProject(updated)
}

export function setOrderLocked(id: string, locked: boolean): Project {
  const db = getDb()
  const row = db.get<ProjectRow>('SELECT * FROM projects WHERE id = ?', id)
  if (!row) throw new FoodToolError('UNKNOWN', { messageVi: 'Không tìm thấy dự án này' })
  const updated: ProjectRow = { ...row, order_locked: locked ? 1 : 0, updated_at: Date.now() }
  db.run('UPDATE projects SET order_locked = ?, updated_at = ? WHERE id = ?', updated.order_locked, updated.updated_at, id)
  writeJsonAtomic(path.join(projectDir(row.slug), 'project.json'), projectJson(updated))
  return toProject(updated)
}

export function markLaterStepsReview(id: string, fromStep: number): Project {
  const db = getDb()
  const row = db.get<ProjectRow>('SELECT * FROM projects WHERE id = ?', id)
  if (!row) throw new FoodToolError('UNKNOWN', { messageVi: 'Không tìm thấy dự án này' })
  const statuses = parseStepStatus(row.step_status)
  const fromIndex = Math.min(6, Math.max(0, fromStep - 1))
  for (let i = fromIndex; i < statuses.length; i += 1) {
    statuses[i] = 3
  }
  const updated: ProjectRow = {
    ...row,
    step_status: JSON.stringify(statuses),
    step_current: row.step_current,
    updated_at: Date.now()
  }
  db.run('UPDATE projects SET step_status = ?, updated_at = ? WHERE id = ?', updated.step_status, updated.updated_at, id)
  writeJsonAtomic(path.join(projectDir(row.slug), 'project.json'), projectJson(updated))
  return toProject(updated)
}
