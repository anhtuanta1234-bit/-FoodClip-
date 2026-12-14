import { downloadSourceVideo, detectScenes, getVideoDuration, getVideoResolution, makeThumbnail, computeDHash } from './video'
import { appendProjectRow } from './excel'
import { mediaUrlFor } from '../protocol'
import { updateProjectMeta, getProjectById } from './projects'
import type { ImportSourceInput, ImportSourceResult, PrepareSourceInput, PrepareSourceResult } from '@shared/types'
import { FoodToolError } from '@shared/errors'
import { logger } from './logger'
import { splitCaption, groupDuplicates } from '@shared/scene-utils'
import fs from 'node:fs'
import path from 'node:path'
import { getDb } from '../db'
import { getBootPaths, getDataRoot } from '../paths'
import type { Scene, ScenePatch, CreateScenesInput, FlowImage, FlowStatus } from '@shared/types'
import { projectDirFromRel } from '../storage'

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

function parseImageList(raw: string | null): number[] {
  if (!raw) return []
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.map((value) => Number(value)).filter((value) => Number.isFinite(value) && value > 0)
  } catch {
    return []
  }
}

function parseFlowImages(raw: string | null): FlowImage[] {
  if (!raw) return []
  try {
    const parsed: unknown = JSON.parse(raw)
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

function toScene(row: SceneRow): Scene {
  const flowStatus = row.flow_status === 'dang_chay' || row.flow_status === 'xong' || row.flow_status === 'loi'
    ? (row.flow_status as FlowStatus)
    : 'chua'
  const logoStatus = row.logo_status === 'dang_chay' || row.logo_status === 'xong' || row.logo_status === 'loi'
    ? (row.logo_status as FlowStatus)
    : 'chua'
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
    promptVideoEdited: row.prompt_video_edited === 1,
    gemPrompt: row.gem_prompt,
    gemImages: parseImageList(row.gem_images),
    gemName: row.gem_name ?? null,
    gemAngle: row.gem_angle ?? null,
    productImagePath: row.product_image_path,
    productImageUrl: null,
    flowStatus,
    flowImages: parseFlowImages(row.flow_images),
    flowPrevImages: parseFlowImages(row.flow_images_prev),
    flowNote: row.flow_note,
    logoStatus,
    logoImagePath: row.logo_image_path,
    logoImageUrl: mediaUrlFor(row.logo_image_path),
    logoNote: row.logo_note,
    logoChosen: row.logo_chosen === 1
  }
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
        promptVideoEdited: false,
        gemPrompt: null,
        gemImages: [],
        gemName: null,
        gemAngle: null,
        productImagePath: null,
        productImageUrl: null,
        flowStatus: 'chua',
        flowImages: [],
        flowPrevImages: [],
        flowNote: null,
        logoStatus: 'chua',
        logoImagePath: null,
        logoImageUrl: null,
        logoNote: null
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
  const row = getDb().get<{ rel_dir: string | null }>('SELECT rel_dir FROM projects WHERE slug = ?', slug)
  const dir = row?.rel_dir ? projectDirFromRel(row.rel_dir) : path.join(getDataRoot(), 'DuAn', slug)
  fs.mkdirSync(dir, { recursive: true })
  return dir
}

export function smartSortScenes(projectId: string): { scenes: Scene[]; mode: 'smart' | 'time'; note: string } {
  const scenes = listScenes(projectId)
  if (scenes.length < 2) {
    return { scenes, mode: 'smart', note: 'Chưa đủ cảnh để sắp xếp.' }
  }

  // Sắp xếp thông minh: ưu tiên mạch thời gian + nối cảnh mượt (cảnh sau bắt đầu gần điểm kết cảnh trước),
  // đồng thời tránh để các cảnh gần giống nhau đứng cạnh nhau.
  const remaining = [...scenes].sort((a, b) => {
    const ta = a.tStart ?? Number.MAX_SAFE_INTEGER
    const tb = b.tStart ?? Number.MAX_SAFE_INTEGER
    if (ta !== tb) return ta - tb
    return a.idx - b.idx
  })

  const ordered: Scene[] = []
  // Bắt đầu từ cảnh có mốc thời gian sớm nhất (thường là cảnh mở đầu hợp lý).
  ordered.push(remaining.shift()!)

  const isNearDuplicate = (a: Scene, b: Scene): boolean => {
    if (a.dupOf && (a.dupOf === b.id || a.dupOf === b.dupOf)) return true
    if (b.dupOf && b.dupOf === a.id) return true
    return false
  }

  while (remaining.length > 0) {
    const prev = ordered[ordered.length - 1]!
    const prevEnd = prev.tEnd ?? prev.tStart ?? 0
    let bestIndex = 0
    let bestScore = Number.POSITIVE_INFINITY

    for (let i = 0; i < remaining.length; i += 1) {
      const cand = remaining[i]!
      const start = cand.tStart ?? Number.MAX_SAFE_INTEGER
      const end = cand.tEnd ?? start
      // Khoảng cách mạch nối: cảnh sau bắt đầu càng gần điểm kết cảnh trước càng tốt.
      const gap = Math.abs(start - prevEnd)
      // Phạt nếu quay ngược thời gian quá xa.
      const backtrack = start < prevEnd - 0.75 ? (prevEnd - start) * 2.5 : 0
      // Phạt nhẹ cảnh gần giống đứng cạnh nhau để mạch nhìn đỡ lặp.
      const dupPenalty = isNearDuplicate(prev, cand) ? 6 : 0
      // Phạt cảnh quá ngắn đứng giữa mạch (ưu tiên cảnh có độ dài ổn).
      const dur = Math.max(0, end - start)
      const shortPenalty = dur > 0 && dur < 0.6 ? 1.5 : 0
      const score = gap + backtrack + dupPenalty + shortPenalty
      if (score < bestScore) {
        bestScore = score
        bestIndex = i
      }
    }

    const [picked] = remaining.splice(bestIndex, 1)
    ordered.push(picked!)
  }

  // Hậu kiểm: nếu cảnh đầu tiên rất ngắn và có cảnh mở đầu dài hơn ở gần đầu, giữ nguyên (đã chọn theo thời gian).
  reorderScenes(projectId, ordered.map((scene) => scene.id))
  return {
    scenes: listScenes(projectId),
    mode: 'smart',
    note: 'Đã sắp xếp cảnh thông minh theo mạch nối hợp lý.'
  }
}

function ensureDir(dir: string): void {
  fs.mkdirSync(dir, { recursive: true })
}

function safeCopyFile(source: string, target: string): void {
  ensureDir(path.dirname(target))
  fs.copyFileSync(source, target)
}

export async function prepareSourceVideo(input: PrepareSourceInput): Promise<PrepareSourceResult> {
  const project = getProjectById(input.projectId)
  const sourceDir = path.join(project.projectDir, '01_nguon')
  ensureDir(sourceDir)

  let sourcePath = project.sourcePath
  const shouldFetch = Boolean(input.force) || !sourcePath

  if (shouldFetch) {
    if (input.localPath && fs.existsSync(input.localPath)) {
      const ext = path.extname(input.localPath).toLowerCase() || '.mp4'
      sourcePath = path.join(sourceDir, `source${ext}`)
      safeCopyFile(input.localPath, sourcePath)
    } else if (input.sourceUrl && input.sourceUrl.trim()) {
      sourcePath = await downloadSourceVideo(input.sourceUrl.trim(), sourceDir)
    }
  }

  if (!sourcePath || !fs.existsSync(sourcePath)) {
    throw new FoodToolError('UNKNOWN', {
      messageVi: 'Chưa có video nguồn',
      fixHint: 'Dán link TikTok hoặc chọn video từ máy để FoodClip tải về trước.'
    })
  }

  const sourceUrl = input.sourceUrl?.trim() || project.sourceUrl || null
  updateProjectMeta(project.id, { sourceUrl })
  const durationSeconds = await getVideoDuration(sourcePath)
  logger.info('scenes', 'Đã chuẩn bị video nguồn', { projectId: project.id, sourcePath })
  return { project: getProjectById(project.id), sourcePath, durationSeconds }
}

export async function importSourceVideo(input: ImportSourceInput): Promise<ImportSourceResult> {
  const project = getProjectById(input.projectId)
  const dir = project.projectDir
  const sourceDir = path.join(dir, '01_nguon')
  const scenesDir = path.join(dir, '02_canh')
  const thumbsDir = path.join(dir, '.thumbs')
  ensureDir(sourceDir)
  ensureDir(scenesDir)
  ensureDir(thumbsDir)

  let sourcePath = project.sourcePath
  const needsFetch = Boolean(input.force) || Boolean(input.localPath) || !sourcePath
  if (needsFetch) {
    if (input.localPath && fs.existsSync(input.localPath)) {
      const ext = path.extname(input.localPath).toLowerCase() || '.mp4'
      sourcePath = path.join(sourceDir, `source${ext}`)
      safeCopyFile(input.localPath, sourcePath)
    } else if (input.sourceUrl && input.sourceUrl.trim()) {
      sourcePath = await downloadSourceVideo(input.sourceUrl.trim(), sourceDir)
    }
  }
  if (!sourcePath || !fs.existsSync(sourcePath)) {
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

  // Giữ link nguồn đã tải trước đó: bấm “Lấy cảnh” không được xoá link khỏi dự án.
  const savedSourceUrl = input.sourceUrl?.trim() || project.sourceUrl || null

  const created = createScenes(project.id, {
    sourcePath,
    sourceUrl: savedSourceUrl,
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
    sourceUrl: savedSourceUrl
  })
  db.run(
    `UPDATE projects SET step_current = 1, step_status = ?, updated_at = ? WHERE id = ?`,
    JSON.stringify([2, 0, 0, 0, 0, 0, 0, 0]),
    Date.now(),
    project.id
  )

  // Ghi Excel (kh\u00f4ng l\u00e0m h\u1ecfng lu\u1ed3ng ch\u00ednh n\u1ebfu Excel \u0111ang b\u1ecb kh\u00f3a).
  let excelFile = null
  let excelWarning = null
  try {
    const excel = await appendProjectRow({
      projectId: project.id,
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

/**
 * Thư mục chứa bộ ảnh gốc đã sắp xếp/kết hợp của một cảnh (Bước 2).
 * Ví dụ: <dự án>\_anhtamkethop\canh_01\01_anh_1.webp + 02_anh_4.webp
 */
export function combinedSetDir(projectId: string, sceneIdx: number): string {
  const project = getProjectById(projectId)
  return path.join(project.projectDir, '_anhtamkethop', `canh_${String(sceneIdx).padStart(2, '0')}`)
}

/**
 * Đồng bộ bộ ảnh kết hợp của một cảnh ra thư mục _anhtamkethop và trả về
 * danh sách tệp đúng thứ tự trái → phải như Bước 2.
 */
export function ensureSceneCombinedSet(projectId: string, scene: Scene): string[] {
  const scenes = projectScenes(projectId)
  const byIdx = new Map(scenes.map((item) => [item.idx, item]))
  const numbers = scene.gemImages.length > 0 ? scene.gemImages : [scene.idx]
  const sources = numbers
    .map((n) => byIdx.get(n)?.thumbPath ?? null)
    .filter((file): file is string => Boolean(file && fs.existsSync(file)))
  if (sources.length === 0) {
    if (scene.thumbPath && fs.existsSync(scene.thumbPath)) sources.push(scene.thumbPath)
  }
  if (sources.length === 0) return []

  const dir = combinedSetDir(projectId, scene.idx)
  ensureDir(dir)
  // Xoá bộ cũ để không lẫn ảnh của lần chạy trước.
  for (const name of fs.readdirSync(dir)) {
    try {
      fs.rmSync(path.join(dir, name), { force: true })
    } catch {
      // bỏ qua tệp đang bị khoá
    }
  }
  const files: string[] = []
  sources.forEach((source, index) => {
    const ext = path.extname(source).toLowerCase() || '.webp'
    const imageNo = numbers[index] ?? scene.idx
    const target = path.join(dir, `${String(index + 1).padStart(2, '0')}_anh_${imageNo}${ext}`)
    try {
      fs.copyFileSync(source, target)
      files.push(target)
    } catch (error) {
      logger.warn('scenes', 'Không lưu được ảnh kết hợp Bước 2', { error: String(error), target })
    }
  })
  return files
}

/** Lưu lại bộ ảnh kết hợp cho tất cả cảnh (gọi khi xác nhận Bước 2). */
export function syncCombinedSets(projectId: string): void {
  for (const scene of projectScenes(projectId)) {
    ensureSceneCombinedSet(projectId, scene)
  }
}

/** Lưu kết quả Bước 2 (Gem) cho một cảnh. */
export function saveSceneGem(
  sceneId: string,
  prompt: string | null,
  images: number[],
  meta?: { name?: string | null; angle?: string | null }
): void {
  getDb().run(
    'UPDATE scenes SET gem_prompt = ?, gem_images = ?, gem_name = ?, gem_angle = ? WHERE id = ?',
    prompt,
    JSON.stringify(images),
    meta?.name ?? null,
    meta?.angle ?? null,
    sceneId
  )
}

export function setSceneProductImage(sceneId: string, filePath: string | null): Scene | null {
  getDb().run('UPDATE scenes SET product_image_path = ? WHERE id = ?', filePath, sceneId)
  const row = getDb().get<SceneRow>('SELECT * FROM scenes WHERE id = ?', sceneId)
  return row ? { ...toScene(row), productImageUrl: mediaUrlFor(row.product_image_path) } : null
}

export function saveSceneFlow(
  sceneId: string,
  status: FlowStatus,
  images: FlowImage[],
  note: string | null
): Scene | null {
  getDb().run(
    'UPDATE scenes SET flow_status = ?, flow_images = ?, flow_note = ? WHERE id = ?',
    status,
    JSON.stringify(images),
    note,
    sceneId
  )
  const row = getDb().get<SceneRow>('SELECT * FROM scenes WHERE id = ?', sceneId)
  return row ? { ...toScene(row), productImageUrl: mediaUrlFor(row.product_image_path) } : null
}

/**
 * Lưu ảnh của lượt chạy trước đó để xem lại khi bắt đầu lượt chạy mới hoàn toàn.
 * Bản sao file được giữ riêng trong thư mục lượt-trước-<thời điểm> để lượt mới
 * (vẫn ghi đè flow_1..4 trong _anhtam2K) không làm mất ảnh lượt trước.
 */
export function archiveSceneFlowRun(sceneId: string, previousImages: FlowImage[]): void {
  if (!previousImages || previousImages.length === 0) return
  const row = getDb().get<SceneRow>('SELECT * FROM scenes WHERE id = ?', sceneId)
  if (!row) return
  let archived = previousImages
  try {
    const proj = getDb().get<{ rel_dir: string | null }>('SELECT rel_dir FROM projects WHERE id = ?', row.project_id)
    if (proj?.rel_dir) {
      const scene = toScene(row)
      const stamp = new Date().toISOString().replace(/[:.]/g, '-')
      const dir = path.join(
        projectDirFromRel(proj.rel_dir),
        '_anhtam2K',
        `canh_${String(scene.idx).padStart(2, '0')}`,
        `luot-truoc-${stamp}`
      )
      archived = previousImages.map((image, index) => {
        if (!image.path || !fs.existsSync(image.path)) return image
        fs.mkdirSync(dir, { recursive: true })
        const ext = path.extname(image.path).toLowerCase() || '.png'
        const target = path.join(dir, `flow_${index + 1}${ext}`)
        if (path.resolve(image.path) !== path.resolve(target)) fs.copyFileSync(image.path, target)
        return { ...image, path: target, url: mediaUrlFor(target) }
      })
    }
  } catch {
    // Không sao chép được thì vẫn giữ đường dẫn ảnh cũ để xem lại.
  }
  getDb().run('UPDATE scenes SET flow_images_prev = ? WHERE id = ?', JSON.stringify(archived), sceneId)
}

/** Chọn một ảnh Flow làm ảnh chính thức của cảnh. */
export function chooseSceneFlowImage(sceneId: string, imageIndex: number): Scene | null {
  const row = getDb().get<SceneRow>('SELECT * FROM scenes WHERE id = ?', sceneId)
  if (!row) return null
  const images = parseFlowImages(row.flow_images).map((image, index) => ({
    ...image,
    chosen: index === imageIndex
  }))
  getDb().run('UPDATE scenes SET flow_images = ? WHERE id = ?', JSON.stringify(images), sceneId)
  const updated = getDb().get<SceneRow>('SELECT * FROM scenes WHERE id = ?', sceneId)
  return updated ? { ...toScene(updated), productImageUrl: mediaUrlFor(updated.product_image_path) } : null
}

/** Xoá kết quả Bước 3 của một cảnh để chạy lại. */
export function resetSceneFlow(sceneId: string): Scene | null {
  getDb().run(
    "UPDATE scenes SET flow_status = 'chua', flow_images = NULL, flow_images_prev = NULL, flow_note = NULL WHERE id = ?",
    sceneId
  )
  const row = getDb().get<SceneRow>('SELECT * FROM scenes WHERE id = ?', sceneId)
  return row ? { ...toScene(row), productImageUrl: mediaUrlFor(row.product_image_path) } : null
}

/** Lưu prompt Gem do người dùng sửa tay ở Bước 2. */
export function saveSceneGemPrompt(sceneId: string, prompt: string | null): Scene | null {
  getDb().run('UPDATE scenes SET gem_prompt = ? WHERE id = ?', prompt, sceneId)
  const row = getDb().get<SceneRow>('SELECT * FROM scenes WHERE id = ?', sceneId)
  return row ? { ...toScene(row), productImageUrl: mediaUrlFor(row.product_image_path) } : null
}

/** Lưu prompt video do người dùng sửa tay ở bước Prompt video. */
export function saveScenePromptVideo(sceneId: string, prompt: string | null): Scene | null {
  getDb().run('UPDATE scenes SET prompt_video = ?, prompt_video_edited = 1 WHERE id = ?', prompt, sceneId)
  const row = getDb().get<SceneRow>('SELECT * FROM scenes WHERE id = ?', sceneId)
  return row ? { ...toScene(row), productImageUrl: mediaUrlFor(row.product_image_path) } : null
}

/** Lưu kết quả xoá logo của một cảnh. Ảnh mới luôn ở trạng thái chưa được người dùng bấm Chọn. */
export function saveSceneLogo(sceneId: string, status: FlowStatus, imagePath: string | null, note: string | null): Scene | null {
  getDb().run(
    status === 'xong'
      ? 'UPDATE scenes SET logo_status = ?, logo_image_path = ?, logo_note = ?, logo_chosen = 0 WHERE id = ?'
      : 'UPDATE scenes SET logo_status = ?, logo_image_path = ?, logo_note = ? WHERE id = ?',
    status,
    imagePath,
    note,
    sceneId
  )
  const row = getDb().get<SceneRow>('SELECT * FROM scenes WHERE id = ?', sceneId)
  return row ? { ...toScene(row), productImageUrl: mediaUrlFor(row.product_image_path) } : null
}

/** Người dùng đã xem ảnh xoá logo và bấm "Chọn" (Bước 4, bước 6). */
export function chooseSceneLogo(sceneId: string): Scene | null {
  getDb().run('UPDATE scenes SET logo_chosen = 1 WHERE id = ?', sceneId)
  const row = getDb().get<SceneRow>('SELECT * FROM scenes WHERE id = ?', sceneId)
  return row ? { ...toScene(row), productImageUrl: mediaUrlFor(row.product_image_path) } : null
}

export function resetSceneLogo(sceneId: string): Scene | null {
  getDb().run(
    "UPDATE scenes SET logo_status = 'chua', logo_image_path = NULL, logo_note = NULL, logo_chosen = 0 WHERE id = ?",
    sceneId
  )
  const row = getDb().get<SceneRow>('SELECT * FROM scenes WHERE id = ?', sceneId)
  return row ? { ...toScene(row), productImageUrl: mediaUrlFor(row.product_image_path) } : null
}

/** Ảnh đã chọn của cảnh sau Bước 3 (ảnh Flow), ưu tiên ảnh đang được chọn. */
export function chosenSceneImage(scene: Scene): string | null {
  const chosen = scene.flowImages.find((image) => image.chosen && image.path)
  if (chosen?.path && fs.existsSync(chosen.path)) return chosen.path
  const first = scene.flowImages.find((image) => image.path && fs.existsSync(image.path))
  if (first?.path) return first.path
  return null
}

export function projectScenes(projectId: string): Scene[] {
  return getDb()
    .all<SceneRow>('SELECT * FROM scenes WHERE project_id = ? ORDER BY idx ASC', projectId)
    .map((row) => ({ ...toScene(row), productImageUrl: mediaUrlFor(row.product_image_path) }))
}
