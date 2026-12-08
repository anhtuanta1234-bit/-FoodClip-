import fs from 'node:fs'
import path from 'node:path'
import { getDb } from '../db'
import { getBootPaths } from '../paths'
import type { Scene, ScenePatch, CreateScenesInput } from '@shared/types'

export interface SceneFrame {
  tStart: number
  tEnd: number
  thumbPath: string
  hash: string
  dupOf: string | null
  dupCount: number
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

function toScene(row: SceneRow): Scene {
  return {
    id: row.id,
    projectId: row.project_id,
    idx: row.idx,
    tStart: row.t_start,
    tEnd: row.t_end,
    thumbPath: row.thumb_path,
    thumbUrl: null,
    dupOf: row.dup_of,
    dupCount: row.dup_count,
    selected: row.selected === 1,
    promptImage: row.prompt_image,
    promptImageEdited: row.prompt_image_edited === 1,
    promptVideo: row.prompt_video,
    promptVideoEdited: row.prompt_video_edited === 1
  }
}

function projectDir(slug: string): string {
  const root = getBootPaths().dataRoot
  if (!root) throw new Error('Chưa chọn thư mục dữ liệu')
  return path.join(root, 'DuAn', slug)
}

export function listScenes(projectId: string): Scene[] {
  return getDb()
    .all<SceneRow>('SELECT * FROM scenes WHERE project_id = ? ORDER BY idx ASC', projectId)
    .map(toScene)
}

export function createScenes(projectId: string, payload: CreateScenesInput): Scene[] {
  const frames = [...payload.frames].sort((a, b) => a.tStart - b.tStart)
  const db = getDb()
  const created: Scene[] = []
  db.transaction(() => {
    frames.forEach((frame, index) => {
      const id = `scene_${Date.now().toString(36)}_${index}_${Math.random().toString(36).slice(2, 8)}`
      db.run(
        `INSERT INTO scenes (id, project_id, idx, t_start, t_end, thumb_path, dup_of, dup_count, selected, prompt_image, prompt_image_edited, prompt_video, prompt_video_edited)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, NULL, 0, NULL, 0)`,
        id,
        projectId,
        index + 1,
        frame.tStart,
        frame.tEnd,
        frame.thumbPath,
        frame.dupOf,
        frame.dupCount
      )
      created.push({
        id,
        projectId,
        idx: index + 1,
        tStart: frame.tStart,
        tEnd: frame.tEnd,
        thumbPath: frame.thumbPath,
        thumbUrl: null,
        dupOf: frame.dupOf,
        dupCount: frame.dupCount,
        selected: true,
        promptImage: null,
        promptImageEdited: false,
        promptVideo: null,
        promptVideoEdited: false
      })
    })
    db.run(
      `UPDATE projects SET source_url = ?, caption = ?, hashtags = ?, product_name = ?, product_info = ?, updated_at = ? WHERE id = ?`,
      payload.sourceUrl,
      payload.caption,
      payload.hashtags,
      payload.productName,
      payload.productInfo,
      Date.now(),
      projectId
    )
  })
  return created
}

export function updateScene(id: string, patch: ScenePatch): Scene | null {
  const db = getDb()
  const row = db.get<SceneRow>('SELECT * FROM scenes WHERE id = ?', id)
  if (!row) return null
  db.run(
    `UPDATE scenes SET
      selected = ?,
      t_start = ?,
      t_end = ?,
      dup_of = ?,
      dup_count = ?
     WHERE id = ?`,
    patch.selected === undefined ? row.selected === 1 : patch.selected ? 1 : 0,
    patch.tStart === undefined ? row.t_start : patch.tStart,
    patch.tEnd === undefined ? row.t_end : patch.tEnd,
    patch.dupOf === undefined ? row.dup_of : patch.dupOf,
    patch.dupCount === undefined ? row.dup_count : patch.dupCount,
    id
  )
  const updated = db.get<SceneRow>('SELECT * FROM scenes WHERE id = ?', id)
  return updated ? toScene(updated) : null
}

export function deleteScenes(projectId: string, sceneIds: string[]): number {
  const db = getDb()
  let removed = 0
  for (const id of sceneIds) {
    const scene = db.get<{ project_id: string }>('SELECT project_id FROM scenes WHERE id = ? AND project_id = ?', id, projectId)
    if (!scene) continue
    db.run('DELETE FROM scenes WHERE id = ? AND project_id = ?', id, projectId)
    removed += 1
  }
  if (removed > 0) {
    reindexScenes(projectId)
  }
  return removed
}

export function reorderScenes(projectId: string, orderedIds: string[]): Scene[] {
  const db = getDb()
  const rows = db.all<{ id: string }>('SELECT id FROM scenes WHERE project_id = ? ORDER BY idx ASC', projectId)
  const known = new Set(rows.map((row) => row.id))
  const ordered = orderedIds.filter((id) => known.has(id))
  db.transaction(() => {
    ordered.forEach((id, index) => {
      db.run('UPDATE scenes SET idx = ? WHERE id = ? AND project_id = ?', index + 1, id, projectId)
    })
  })
  return listScenes(projectId)
}

export function reindexScenes(projectId: string): void {
  const rows = getDb().all<{ id: string }>('SELECT id FROM scenes WHERE project_id = ? ORDER BY idx ASC', projectId)
  rows.forEach((row, index) => {
    getDb().run('UPDATE scenes SET idx = ? WHERE id = ? AND project_id = ?', index + 1, row.id, projectId)
  })
}

export function sceneFolder(slug: string): string {
  const dir = projectDir(slug)
  fs.mkdirSync(dir, { recursive: true })
  return dir
}

export function smartSortScenes(projectId: string): { scenes: Scene[]; mode: 'time' | 'gemini'; note: string } {
  // GĐ2: sắp xếp theo mốc thời gian (dự phòng an toàn). Kết nối Gemini sẽ được bật ở GĐ3.
  const scenes = listScenes(projectId)
  const ordered = [...scenes].sort((a, b) => {
    const ta = a.tStart ?? Number.MAX_SAFE_INTEGER
    const tb = b.tStart ?? Number.MAX_SAFE_INTEGER
    if (ta !== tb) return ta - tb
    return a.idx - b.idx
  })
  reorderScenes(projectId, ordered.map((scene) => scene.id))
  return {
    scenes: listScenes(projectId),
    mode: 'time',
    note: 'Đã sắp xếp theo thời gian trong video.'
  }
}

import { downloadSourceVideo, detectScenes, getVideoDuration, getVideoResolution, makeThumbnail, computeDHash } from './video'
import { appendProjectRow } from './excel'
import { mediaUrlFor } from '../protocol'
import { updateProjectMeta, getProjectById } from './projects'
import type { ImportSourceInput, ImportSourceResult } from '@shared/types'
import { FoodToolError } from '@shared/errors'
import { logger } from './logger'
import { splitCaption, groupDuplicates } from '@shared/scene-utils'

function ensureDir(dir: string): void {
  fs.mkdirSync(dir, { recursive: true })
}

function safeCopyFile(source: string, target: string): void {
  ensureDir(path.dirname(target))
  fs.copyFileSync(source, target)
}

export async function importSourceVideo(input: ImportSourceInput): Promise<ImportSourceResult> {
  const project = getProjectById(input.projectId)
  const dir = projectDir(project.slug)
  const sourceDir = path.join(dir, '01_nguon')
  const scenesDir = path.join(dir, '02_canh')
  const thumbsDir = path.join(dir, '.thumbs')
  ensureDir(sourceDir)
  ensureDir(scenesDir)
  ensureDir(thumbsDir)

  let sourcePath: string
  if (input.localPath && fs.existsSync(input.localPath)) {
    const ext = path.extname(input.localPath).toLowerCase() || '.mp4'
    sourcePath = path.join(sourceDir, `source${ext}`)
    safeCopyFile(input.localPath, sourcePath)
  } else if (input.sourceUrl && input.sourceUrl.trim()) {
    sourcePath = await downloadSourceVideo(input.sourceUrl.trim(), sourceDir)
  } else {
    throw new FoodToolError('UNKNOWN', { messageVi: 'Chưa có video nguồn. Hãy dán link TikTok hoặc kéo video từ máy.' })
  }

  const duration = await getVideoDuration(sourcePath)
  const resolution = await getVideoResolution(sourcePath)
  const warning =
    resolution && (resolution.width < 1080 || resolution.height < 1920)
      ? `Video gốc chỉ ${resolution.width}×${resolution.height}, ảnh sẽ được phóng to.`
      : null

  let segments = await detectScenes(sourcePath, 0.25, 0.6)
  if (segments.length === 0) {
    // Không tách được cảnh: coi cả video là một cảnh.
    segments = [{ tStart: 0, tEnd: Math.max(duration, 0.1) }]
  }
  const frames: SceneFrame[] = []
  for (let i = 0; i < segments.length; i += 1) {
    const seg = segments[i]!
    const thumbName = `canh_${String(i + 1).padStart(2, '0')}.webp`
    const thumbPath = path.join(thumbsDir, thumbName)
    const mid = Math.max(seg.tStart, Math.min(seg.tEnd - 0.1, seg.tStart + (seg.tEnd - seg.tStart) * 0.35))
    try {
      await makeThumbnail(sourcePath, mid, thumbPath)
    } catch (error) {
      logger.warn('scenes', 'Không tạo được ảnh xem trước', { error: String(error), index: i + 1 })
    }
    let hash = ''
    try {
      hash = (await computeDHash(sourcePath, mid)) ?? ''
    } catch {
      // bỏ qua nếu không tính được mã ảnh
    }
    frames.push({
      tStart: seg.tStart,
      tEnd: seg.tEnd,
      thumbPath: fs.existsSync(thumbPath) ? thumbPath : '',
      hash,
      dupOf: null,
      dupCount: 0
    })
  }

  // Đánh dấu cảnh gần giống nhau để người dùng dễ lọc.
  const items = frames.map((frame, index) => ({ id: String(index), hash: frame.hash }))
  const dupGroups = groupDuplicates(items, 0.92)
  for (const group of dupGroups) {
    if (group.length < 2) continue
    const [first, ...rest] = group
    if (!first) continue
    const firstIndex = Number(first.id)
    for (const item of rest) {
      const idx = Number(item.id)
      const target = frames[idx]
      if (target) {
        target.dupOf = String(firstIndex)
        target.dupCount = group.length
      }
    }
    const firstFrame = frames[firstIndex]
    if (firstFrame) firstFrame.dupCount = group.length
  }

  const rawCaption = input.caption?.trim() || ''
  const split = splitCaption(rawCaption)
  const finalCaption = split.caption || rawCaption || null
  const finalHashtags = input.hashtags?.trim() || (split.tags.length ? split.tags.map((t) => `#${t}`).join(' ') : null)

  // Xoá cảnh cũ của dự án này trước khi tạo mới (Bước 1 chạy lại).
  const db = getDb()
  db.run('DELETE FROM scenes WHERE project_id = ?', project.id)

  const created = createScenes(project.id, {
    sourcePath,
    sourceUrl: input.sourceUrl?.trim() || null,
    caption: finalCaption,
    hashtags: finalHashtags,
    productName: input.productName?.trim() || project.productName,
    productInfo: input.productInfo?.trim() || project.productInfo,
    status: 'đã lấy cảnh',
    frames
  })

  const updatedProject = updateProjectMeta(project.id, {
    caption: finalCaption,
    hashtags: finalHashtags,
    productName: input.productName?.trim() || project.productName,
    productInfo: input.productInfo?.trim() || project.productInfo,
    sourceUrl: input.sourceUrl?.trim() || null
  })
  db.run(
    `UPDATE projects SET step_current = 1, step_status = ?, updated_at = ? WHERE id = ?`,
    JSON.stringify([2, 0, 0, 0, 0, 0, 0]),
    Date.now(),
    project.id
  )

  // Ghi Excel (kh\u00f4ng l\u00e0m h\u1ecfng lu\u1ed3ng ch\u00ednh n\u1ebfu Excel \u0111ang b\u1ecb kh\u00f3a).
  let excelFile = null
  let excelWarning = null
  try {
    const excel = await appendProjectRow({
      name: updatedProject.name,
      sourceUrl: updatedProject.sourceUrl,
      caption: updatedProject.caption,
      hashtags: updatedProject.hashtags,
      productName: updatedProject.productName,
      productInfo: updatedProject.productInfo,
      sourceFileName: path.basename(sourcePath),
      status: '\u0111\u00e3 l\u1ea5y c\u1ea3nh'
    })
    if (excel.ok) {
      excelFile = excel.file
      const root = getBootPaths().dataRoot ?? ''
      db.run('UPDATE projects SET excel_file = ?, excel_row = ?, updated_at = ? WHERE id = ?', path.relative(root, excel.file), excel.row, Date.now(), project.id)
    } else {
      excelWarning = excel.messageVi
    }
  } catch (error) {
    logger.warn('excel', 'Khong ghi duoc Excel', { error: String(error) })
    excelWarning = 'Ch\u01b0a ghi \u0111\u01b0\u1ee3c v\u00e0o Excel. B\u1ea1n c\u00f3 th\u1ec3 th\u1eed l\u1ea1i sau.'
  }

  const finalProject = getProjectById(project.id)
  const scenesWithUrls = created.map((scene) => ({
    ...scene,
    thumbUrl: mediaUrlFor(scene.thumbPath)
  }))

  return {
    project: finalProject,
    scenes: scenesWithUrls,
    excelFile,
    sourcePath,
    durationSeconds: duration,
    warning,
    excelWarning
  }
}
