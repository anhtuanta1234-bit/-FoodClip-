import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import type {
  CreateProjectInput,
  Project,
  ProjectNameCheck,
  ProjectOpenResult,
  ProjectSummary,
  Scene,
  StepStatus
} from '@shared/types'
import { FoodToolError } from '@shared/errors'
import { ensureProjectFolders, getDataRoot } from '../paths'
import { writeJsonAtomic } from '../path-utils'
import { mediaUrlFor } from '../protocol'
import { assertInside, uniqueSlug, validateProjectName } from '@shared/paths-core'
import { findBareVideoConflict, normalizeProjectName } from '@shared/name-utils'
import { dayFolderName } from '@shared/excel-utils'
import { getDb } from '../db'
import { dayDirFor, pickProjectFolder, projectDirFromRel } from '../storage'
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
  rel_dir: string | null
  day_key: string | null
  gem_state: string | null
  gem_message: string | null
  video_state: string | null
  video_message: string | null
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
  gem_prompt: string | null
  gem_images: string | null
  gem_name: string | null
  gem_angle: string | null
  product_image_path: string | null
  flow_status: string | null
  flow_images: string | null
  flow_images_prev: string | null
  flow_note: string | null
  logo_status: string | null
  logo_image_path: string | null
  logo_note: string | null
  logo_chosen: number | null
}

function parseStepStatus(raw: string): StepStatus[] {
  const empty: StepStatus[] = [0, 0, 0, 0, 0, 0, 0, 0]
  try {
    const parsed = JSON.parse(raw) as unknown
    if (Array.isArray(parsed)) {
      return empty.map((_, index) => {
        const value = parsed[index]
        return value === 1 || value === 2 || value === 3 ? value : 0
      })
    }
  } catch {
    // fall through
  }
  return empty
}

function dirForRow(row: Pick<ProjectRow, 'rel_dir' | 'slug'>): string {
  if (row.rel_dir) return projectDirFromRel(row.rel_dir)
  return path.join(getDataRoot(), 'DuAn', row.slug)
}

function findCover(slug: string, relDir: string | null): string | null {
  const dir = relDir ? projectDirFromRel(relDir) : path.join(getDataRoot(), 'DuAn', slug)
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
  const cover = findCover(row.slug, row.rel_dir)
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    stepCurrent: row.step_current,
    stepStatus: parseStepStatus(row.step_status),
    orderLocked: Boolean(row.order_locked),
    coverPath: cover,
    coverUrl: mediaUrlFor(cover),
    folderPath: dirForRow(row),
    sceneCount: sceneCount(row.id),
    exportedAt: row.exported_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  }
}

function findSourceFile(dir: string): string | null {
  const sourceDir = path.join(dir, '01_nguon')
  if (!fs.existsSync(sourceDir)) return null
  const files = fs.readdirSync(sourceDir).filter((name) => name.toLowerCase().startsWith('source.'))
  const file = files[0]
  return file ? path.join(sourceDir, file) : null
}

function toProject(row: ProjectRow): Project {
  const dir = dirForRow(row)
  const sourcePath = findSourceFile(dir)
  return {
    ...toSummary(row),
    dayKey: row.day_key ?? dayFolderName(new Date(row.created_at)),
    relDir: row.rel_dir ?? '',
    productName: row.product_name,
    productInfo: row.product_info,
    caption: row.caption,
    hashtags: row.hashtags,
    sourceUrl: row.source_url,
    templateId: row.template_id,
    excelFile: row.excel_file,
    excelRow: row.excel_row,
    projectDir: dir,
    sourcePath,
    sourceUrlMedia: mediaUrlFor(sourcePath),
    gemState: (row.gem_state as Project['gemState']) ?? 'chua',
    gemMessage: row.gem_message,
    videoGemState: (row.video_state as Project['videoGemState']) ?? 'chua',
    videoGemMessage: row.video_message
  }
}

function toScene(row: SceneRow): Scene {
  let gemImages: number[] = []
  try {
    const parsed: unknown = row.gem_images ? JSON.parse(row.gem_images) : []
    if (Array.isArray(parsed)) gemImages = parsed.map((value) => Number(value)).filter((value) => Number.isFinite(value))
  } catch {
    gemImages = []
  }
  const parseFlowList = (raw: string | null | undefined): Scene['flowImages'] => {
    try {
      const parsed: unknown = raw ? JSON.parse(raw) : []
      if (!Array.isArray(parsed)) return []
      return parsed
        .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
        .map((item) => ({
          path: typeof item.path === 'string' ? item.path : null,
          url: typeof item.url === 'string' ? item.url : null,
          percent: typeof item.percent === 'number' ? item.percent : null,
          chosen: Boolean(item.chosen)
        }))
    } catch {
      return []
    }
  }
  const flowImages = parseFlowList(row.flow_images)
  const flowPrevImages = parseFlowList(row.flow_images_prev)
  const flowStatus =
    row.flow_status === 'dang_chay' || row.flow_status === 'xong' || row.flow_status === 'loi'
      ? row.flow_status
      : 'chua'
  const logoStatus =
    row.logo_status === 'dang_chay' || row.logo_status === 'xong' || row.logo_status === 'loi'
      ? row.logo_status
      : 'chua'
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
    promptVideoEdited: Boolean(row.prompt_video_edited),
    gemPrompt: row.gem_prompt,
    gemImages,
    gemName: row.gem_name ?? null,
    gemAngle: row.gem_angle ?? null,
    productImagePath: row.product_image_path,
    productImageUrl: mediaUrlFor(row.product_image_path),
    flowStatus,
    flowImages,
    flowPrevImages,
    flowNote: row.flow_note,
    logoStatus,
    logoImagePath: row.logo_image_path,
    logoImageUrl: mediaUrlFor(row.logo_image_path),
    logoNote: row.logo_note,
    logoChosen: row.logo_chosen === 1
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

/**
 * Kiểm tra tên dự án khi người dùng đang nhập: độ dài/ký tự, trùng chính xác,
 * và trùng kiểu "- video" không số. Dùng chung cho tạo mới, đổi tên và kiểm tra trực tiếp.
 */
export function checkProjectName(raw: string, excludeId?: string | null): ProjectNameCheck {
  const value = normalizeProjectName(raw ?? '')
  const validation = validateProjectName(raw ?? '')
  if (!validation.ok) {
    const messageVi =
      validation.reason === 'reserved'
        ? 'Tên này không dùng được trên Windows. Hãy chọn tên khác.'
        : validation.reason === 'length'
          ? 'Tên dự án cần từ 3 đến 60 ký tự.'
          : 'Tên dự án không được chứa \\ / : * ? " < > |'
    return { ok: false, value, reason: validation.reason, messageVi }
  }
  const db = getDb()
  const existing = excludeId
    ? db.all<{ id: string; name: string }>('SELECT id, name FROM projects WHERE id <> ?', excludeId)
    : db.all<{ id: string; name: string }>('SELECT id, name FROM projects')
  const duplicate = existing.find((row) => row.name.toLowerCase() === validation.value.toLowerCase())
  if (duplicate) {
    return {
      ok: false,
      value: validation.value,
      reason: 'duplicate',
      messageVi: `Tên dự án “${duplicate.name}” đã được dùng. Hãy thêm số video hoặc chọn tên khác.`
    }
  }
  // "- video" không số thì trùng; "- video 1" / "- video 2" khác số thì không trùng
  const conflict = findBareVideoConflict(validation.value, existing, excludeId ?? undefined)
  if (conflict) {
    return {
      ok: false,
      value: validation.value,
      reason: 'duplicate',
      messageVi: `Tên này trùng với dự án “${conflict.name}”. “- video 1” và “- video 2” không trùng nhau, nhưng “- video” (không số) thì trùng. Hãy thêm số video hoặc đổi tên khác.`
    }
  }
  return { ok: true, value: validation.value, reason: null, messageVi: null }
}

function throwNameCheckError(check: ProjectNameCheck): never {
  throw new FoodToolError(check.reason === 'duplicate' ? 'DUPLICATE_NAME' : 'INVALID_NAME', {
    messageVi: check.messageVi ?? undefined
  })
}

export function createProject(input: CreateProjectInput): Project {
  const check = checkProjectName(input.name ?? '')
  if (!check.ok) throwNameCheckError(check)
  const validation = { ok: true as const, value: check.value }
  const db = getDb()
  const existing = db.all<{ id: string; slug: string; name: string }>('SELECT id, slug, name FROM projects')
  const slug = uniqueSlug(validation.value, existing.map((row) => row.slug))
  const id = randomUUID()
  const now = Date.now()
  const dayKey = dayFolderName(new Date(now))
  const dayDir = dayDirFor(now)
  fs.mkdirSync(dayDir, { recursive: true })
  const dir = pickProjectFolder(dayDir, validation.value, id)
  fs.mkdirSync(dir, { recursive: true })
  ensureProjectFolders(dir)
  const relDir = path.relative(getDataRoot(), dir)
  const row: ProjectRow = {
    id,
    name: validation.value,
    slug,
    step_current: 1,
    step_status: '[1,0,0,0,0,0,0,0]',
    order_locked: 0,
    product_name: input.productName ?? null,
    product_info: input.productInfo ?? null,
    caption: input.caption ?? null,
    hashtags: input.hashtags ?? null,
    source_url: null,
    template_id: null,
    excel_file: null,
    excel_row: null,
    exported_at: null,
    created_at: now,
    updated_at: now,
    rel_dir: relDir,
    day_key: dayKey,
    gem_state: 'chua',
    gem_message: null,
    video_state: 'chua',
    video_message: null
  }
  db.run(
    `INSERT INTO projects (id, name, slug, step_current, step_status, order_locked, product_name, product_info, caption, hashtags, created_at, updated_at, rel_dir, day_key, gem_state)
     VALUES (?, ?, ?, 1, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, 'chua')`,
    row.id,
    row.name,
    row.slug,
    row.step_status,
    row.product_name,
    row.product_info,
    row.caption,
    row.hashtags,
    row.created_at,
    row.updated_at,
    row.rel_dir,
    row.day_key
  )
  writeJsonAtomic(path.join(dir, 'project.json'), projectJson(row))
  return toProject(row)
}

function projectJson(row: ProjectRow): Record<string, unknown> {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    dayKey: row.day_key,
    relDir: row.rel_dir,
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
  const db = getDb()
  const current = db.get<ProjectRow>('SELECT * FROM projects WHERE id = ?', id)
  if (!current) throw new FoodToolError('UNKNOWN', { messageVi: 'Không tìm thấy dự án này' })
  const check = checkProjectName(name, id)
  if (!check.ok) throwNameCheckError(check)
  const validation = { ok: true as const, value: check.value }
  const currentDir = dirForRow(current)
  const targetDir = pickProjectFolder(path.dirname(currentDir), validation.value, id)
  let relDir = current.rel_dir
  if (path.resolve(targetDir) !== path.resolve(currentDir)) {
    try {
      fs.renameSync(currentDir, targetDir)
      relDir = path.relative(getDataRoot(), targetDir)
    } catch {
      // Không đổi được tên thư mục (file đang mở) thì vẫn đổi tên dự án.
    }
  }
  db.run('UPDATE projects SET name = ?, rel_dir = ?, updated_at = ? WHERE id = ?', validation.value, relDir, Date.now(), id)
  const updated = { ...current, name: validation.value, rel_dir: relDir, updated_at: Date.now() }
  writeJsonAtomic(path.join(dirForRow(updated), 'project.json'), projectJson(updated))
  return toProject(updated)
}

export function setProjectStep(id: string, step: number, status?: StepStatus): Project {
  const db = getDb()
  const row = db.get<ProjectRow>('SELECT * FROM projects WHERE id = ?', id)
  if (!row) throw new FoodToolError('UNKNOWN', { messageVi: 'Không tìm thấy dự án này' })
  const statuses = parseStepStatus(row.step_status)
  const safeStep = Math.min(8, Math.max(1, step))
  if (status !== undefined) statuses[safeStep - 1] = status
  const updated: ProjectRow = {
    ...row,
    step_current: safeStep,
    step_status: JSON.stringify(statuses),
    updated_at: Date.now()
  }
  db.run('UPDATE projects SET step_current = ?, step_status = ?, updated_at = ? WHERE id = ?', safeStep, updated.step_status, updated.updated_at, id)
  writeJsonAtomic(path.join(dirForRow(updated), 'project.json'), projectJson(updated))
  return toProject(updated)
}

/** Đánh dấu một bước đã xong và mở bước kế tiếp. Dùng cho nút xác nhận. */
export function completeStep(id: string, step: number, nextStep: number): Project {
  const db = getDb()
  const row = db.get<ProjectRow>('SELECT * FROM projects WHERE id = ?', id)
  if (!row) throw new FoodToolError('UNKNOWN', { messageVi: 'Không tìm thấy dự án này' })
  const statuses = parseStepStatus(row.step_status)
  const from = Math.min(8, Math.max(1, step)) - 1
  const to = Math.min(8, Math.max(1, nextStep)) - 1
  statuses[from] = 2
  if (to > from && statuses[to] !== 2) statuses[to] = 1
  const updated: ProjectRow = {
    ...row,
    step_current: Math.min(8, Math.max(1, nextStep)),
    step_status: JSON.stringify(statuses),
    updated_at: Date.now()
  }
  db.run('UPDATE projects SET step_current = ?, step_status = ?, updated_at = ? WHERE id = ?', updated.step_current, updated.step_status, updated.updated_at, id)
  writeJsonAtomic(path.join(dirForRow(updated), 'project.json'), projectJson(updated))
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
  const srcDir = source.projectDir
  const dayKey = dayFolderName(new Date(now))
  const dayDir = dayDirFor(now)
  fs.mkdirSync(dayDir, { recursive: true })
  const destDir = pickProjectFolder(dayDir, newName, newId)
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
    updated_at: now,
    rel_dir: path.relative(getDataRoot(), destDir),
    day_key: dayKey,
    gem_state: 'chua',
    gem_message: null,
    video_state: 'chua',
    video_message: null
  }
  db.run(
    `INSERT INTO projects (id, name, slug, step_current, step_status, order_locked, product_name, product_info, caption, hashtags, source_url, template_id, created_at, updated_at, rel_dir, day_key, gem_state)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'chua')`,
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
    newRow.updated_at,
    newRow.rel_dir,
    newRow.day_key
  )
  writeJsonAtomic(path.join(destDir, 'project.json'), projectJson(newRow))
  return toProject(newRow)
}

export function removeProject(id: string): { name: string } {
  const row = getDb().get<ProjectRow>('SELECT * FROM projects WHERE id = ?', id)
  if (!row) throw new FoodToolError('UNKNOWN', { messageVi: 'Không tìm thấy dự án này' })
  const dir = assertInside(getDataRoot(), dirForRow(row), 'Thư mục dự án')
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
  return assertInside(getDataRoot(), dirForRow(row), 'Thư mục dự án')
}

export function updateProjectMeta(id: string, input: UpdateProjectMetaInput): Project {
  const db = getDb()
  const row = db.get<ProjectRow>('SELECT * FROM projects WHERE id = ?', id)
  if (!row) throw new FoodToolError('UNKNOWN', { messageVi: 'Không tìm thấy dự án này' })
  const updated: ProjectRow = { ...row, updated_at: Date.now() }
  if ('caption' in input) updated.caption = input.caption ?? null
  if ('hashtags' in input) updated.hashtags = input.hashtags ?? null
  if ('productName' in input) updated.product_name = input.productName ?? null
  if ('productInfo' in input) updated.product_info = input.productInfo ?? null
  if ('sourceUrl' in input) updated.source_url = input.sourceUrl ?? null
  if ('templateId' in input) updated.template_id = input.templateId ?? null
  db.run(
    `UPDATE projects SET caption = ?, hashtags = ?, product_name = ?, product_info = ?, source_url = ?, template_id = ?, updated_at = ? WHERE id = ?`,
    updated.caption,
    updated.hashtags,
    updated.product_name,
    updated.product_info,
    updated.source_url,
    updated.template_id,
    updated.updated_at,
    id
  )
  writeJsonAtomic(path.join(dirForRow(updated), 'project.json'), projectJson(updated))
  return toProject(updated)
}

export function setGemState(id: string, state: Project['gemState'], message: string | null): void {
  getDb().run(
    'UPDATE projects SET gem_state = ?, gem_message = ?, updated_at = ? WHERE id = ?',
    state,
    message,
    Date.now(),
    id
  )
}

export function setVideoGemState(id: string, state: Project['videoGemState'], message: string | null): void {
  getDb().run(
    'UPDATE projects SET video_state = ?, video_message = ?, updated_at = ? WHERE id = ?',
    state,
    message,
    Date.now(),
    id
  )
}

export function setOrderLocked(id: string, locked: boolean): Project {
  const db = getDb()
  const row = db.get<ProjectRow>('SELECT * FROM projects WHERE id = ?', id)
  if (!row) throw new FoodToolError('UNKNOWN', { messageVi: 'Không tìm thấy dự án này' })
  const updated: ProjectRow = { ...row, order_locked: locked ? 1 : 0, updated_at: Date.now() }
  db.run('UPDATE projects SET order_locked = ?, updated_at = ? WHERE id = ?', updated.order_locked, updated.updated_at, id)
  writeJsonAtomic(path.join(dirForRow(row), 'project.json'), projectJson(updated))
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
  writeJsonAtomic(path.join(dirForRow(updated), 'project.json'), projectJson(updated))
  return toProject(updated)
}
