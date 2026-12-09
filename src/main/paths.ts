import { app } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import {
  APP_ID,
  DATA_FOLDERS,
  DEFAULT_DATA_ROOT,
  LEGACY_DATA_FOLDERS,
  LEGACY_DATA_ROOT,
  LEGACY_POINTER_DIR_NAME,
  PACKAGE_NAME,
  POINTER_FILE_NAME,
  PROJECT_FOLDERS
} from '@shared/constants'
import {
  isWritableDir,
  pointerFileFor,
  readPointerFile,
  resolveDataRoot,
  writePointerFile
} from './path-utils'

export interface BootPaths {
  appDataDir: string
  pointerFile: string
  dataRoot: string | null
  needsSetup: boolean
  source: string
}

let bootPaths: BootPaths | null = null

export function ensureFolderSafe(dir: string): string {
  fs.mkdirSync(dir, { recursive: true })
  return dir
}

const NON_CRITICAL_MERGE_FOLDERS = new Set(['App', 'NhatKy', 'TamThoi'])

/**
 * Gộp dữ liệu của bố cục cũ (E:\FoodTool) sang nơi lưu mới (E:\FoodClip).
 * Chỉ di chuyển các thư mục dữ liệu, không đụng tới mã nguồn. Nếu một thư mục
 * quan trọng đang bị khoá thì trả lại nguyên trạng và tiếp tục dùng chỗ cũ.
 */
export function mergeLegacyDataRoot(legacyRoot: string, targetRoot: string): boolean {
  const legacy = path.resolve(legacyRoot)
  const target = path.resolve(targetRoot)
  if (legacy.toLowerCase() === target.toLowerCase()) return true
  if (!fs.existsSync(legacy)) return true
  if (!isWritableDir(target)) return false

  const folders = [...DATA_FOLDERS, ...LEGACY_DATA_FOLDERS]
  const moved: Array<{ from: string; to: string }> = []
  for (const folder of folders) {
    const from = path.join(legacy, folder)
    const to = path.join(target, folder)
    if (!fs.existsSync(from) || fs.existsSync(to)) continue
    try {
      fs.renameSync(from, to)
      moved.push({ from, to })
    } catch {
      if (NON_CRITICAL_MERGE_FOLDERS.has(folder)) continue
      for (const item of moved.reverse()) {
        try {
          fs.renameSync(item.to, item.from)
        } catch {
          // Không hoàn tác được thì để nguyên; lần mở sau sẽ gộp tiếp.
        }
      }
      return false
    }
  }
  return true
}

/**
 * Must run before app.whenReady(). Redirects Electron's writable paths to the
 * data root so that heavy data never lands on drive C.
 */
export function bootstrapPaths(): BootPaths {
  const appDataDir = app.getPath('appData')
  const pointerFile = pointerFileFor(appDataDir)
  const legacyPointerFile = path.join(appDataDir, LEGACY_POINTER_DIR_NAME, POINTER_FILE_NAME)

  let resolved = resolveDataRoot({
    appDataDir,
    envRoot: process.env.FOODCLIP_DATA_ROOT ?? null,
    preferredRoot: DEFAULT_DATA_ROOT
  })

  if (!resolved.root) {
    const legacyRoot = readPointerFile(legacyPointerFile)
    if (legacyRoot && isWritableDir(legacyRoot)) {
      resolved = { root: path.resolve(legacyRoot), source: 'pointer', needsSetup: false }
    }
  }

  // Chỉ gộp dữ liệu cũ khi đang trỏ đúng vào ổ cũ E:\FoodTool.
  const isLegacyRoot =
    resolved.root !== null &&
    path.resolve(resolved.root).toLowerCase() === path.resolve(LEGACY_DATA_ROOT).toLowerCase()
  if (isLegacyRoot && resolved.root && mergeLegacyDataRoot(resolved.root, DEFAULT_DATA_ROOT)) {
    resolved = { root: path.resolve(DEFAULT_DATA_ROOT), source: 'default', needsSetup: false }
  }

  const dataRoot = resolved.root
  if (dataRoot) {
    ensureFolderSafe(dataRoot)
    for (const folder of DATA_FOLDERS) ensureFolderSafe(path.join(dataRoot, folder))
    ensureFolderSafe(path.join(dataRoot, 'output', 'video'))
    writePointerFile(pointerFile, dataRoot)
    app.setPath('userData', path.join(dataRoot, 'DuLieuApp'))
    app.setPath('sessionData', path.join(dataRoot, 'DuLieuApp', 'session'))
    app.setPath('temp', path.join(dataRoot, 'TamThoi'))
    app.setPath('logs', path.join(dataRoot, 'NhatKy'))
    app.setPath('crashDumps', path.join(dataRoot, 'NhatKy', 'crash'))
    process.env.TEMP = path.join(dataRoot, 'TamThoi')
    process.env.TMP = path.join(dataRoot, 'TamThoi')
  } else {
    // Chưa có ổ E: dùng chỗ tạm trên C cho tới khi người dùng chọn thư mục.
    const fallback = path.join(appDataDir, PACKAGE_NAME)
    ensureFolderSafe(fallback)
    app.setPath('userData', fallback)
  }

  app.setAppUserModelId(APP_ID)
  bootPaths = {
    appDataDir,
    pointerFile,
    dataRoot,
    needsSetup: resolved.needsSetup,
    source: resolved.source
  }
  return bootPaths
}

export function getBootPaths(): BootPaths {
  if (!bootPaths) throw new Error('Chưa khởi tạo đường dẫn')
  return bootPaths
}

export function getDataRoot(): string {
  const root = bootPaths?.dataRoot
  if (!root) throw new Error('Chưa chọn thư mục dữ liệu')
  return root
}

export function hasDataRoot(): boolean {
  return Boolean(bootPaths?.dataRoot)
}

export function ensureProjectFolders(projectDir: string): void {
  for (const folder of PROJECT_FOLDERS) ensureFolderSafe(path.join(projectDir, folder))
}

export function resourcesDir(): string {
  return app.isPackaged ? process.resourcesPath : path.join(app.getAppPath(), 'resources')
}

export function saveChosenRoot(root: string): void {
  writePointerFile(getBootPaths().pointerFile, root)
  bootPaths = { ...getBootPaths(), dataRoot: root, needsSetup: false, source: 'pointer' }
}

export function relaunchApp(): void {
  app.relaunch()
  app.exit(0)
}

export function logsDir(): string {
  return path.join(getDataRoot(), 'NhatKy')
}
